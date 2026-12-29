import { mkdir, writeFile, rm, appendFile } from "node:fs/promises"
import { createHash } from "node:crypto"
import path from "node:path"
import { Plugin } from "@opencode/plugin/tui"

type RevertMarker = {
  id: string
  sessionID: string
  boundary: { messageID: string; label: string; created: number }
  revertedCount: number
  files: string[]
  transcriptFile: string
  patchFile: string
  createdAt: number
  status: "staged" | "active"
}

type Store = { items: RevertMarker[] }

const ROOT = "/tmp/opencode-revert"
const DAY = 24 * 60 * 60 * 1000
const dbg = (m: string) => appendFile("/tmp/opencode-revert/debug.log", `${new Date().toISOString()} ${m}\n`).catch(() => undefined)

export default Plugin.define({
  id: "opencode-revert.tui",
  async setup(ctx: any) {
    await dbg("setup start")
    const [store, setStore] = ctx.storage.store<Store>("revert-markers", { initial: { items: [] } })
    await mkdir(ROOT, { recursive: true })
    await prune(store, setStore)

    // Revert/Fork live in the built-in message right-click menu.
    // On revert, keep the reverted tail in /tmp inside the SAME session (no fork sessions).
    const stopStaged = ctx.data.on("session.revert.staged", (event: any) => {
      void saveBackup(ctx, store, setStore, event.data).catch((err) => dbg(`backup error: ${errText(err)}`))
    })
    const stopCommitted = ctx.data.on("session.revert.committed", (event: any) => {
      void markActive(store, setStore, event.data).catch((err) => dbg(`commit error: ${errText(err)}`))
    })
    const stopCleared = ctx.data.on("session.revert.cleared", (event: any) => {
      void discardBackup(store, setStore, event.data).catch((err) => dbg(`clear error: ${errText(err)}`))
    })

    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "opencode.revert.backups",
          title: "Revert backups",
          group: "Session",
          palette: true,
          slash: { name: "revert-backups" },
          run: async () => showBackups(ctx, store, setStore),
        },
      ],
    }))

    return () => {
      stopStaged()
      stopCommitted()
      stopCleared()
    }
  },
})

async function prune(store: Store, setStore: (m: (d: Store) => void) => Promise<void>) {
  const now = Date.now()
  const keep: RevertMarker[] = []
  const seen = new Set<string>()
  let changed = false
  for (const item of store.items) {
    if (now - item.createdAt > 7 * DAY || seen.has(item.id)) {
      changed = true
      await rm(dir(item.id), { recursive: true, force: true })
      continue
    }
    seen.add(item.id)
    keep.push(item)
  }
  if (!changed) return
  await setStore((d) => {
    d.items = keep
  })
  await writeManifest(keep)
}

function dir(id: string) {
  return path.join(ROOT, safe(id))
}

function safe(id: string) {
  return id.replace(/[^a-zA-Z0-9._-]/g, "_")
}

async function writeManifest(items: RevertMarker[]) {
  await mkdir(ROOT, { recursive: true })
  await writeFile(path.join(ROOT, "manifest.json"), JSON.stringify({ items }, null, 2))
}

async function saveBackup(ctx: any, store: Store, setStore: (m: (d: Store) => void) => Promise<void>, data: any) {
  const sessionID: string | undefined = data?.sessionID
  const revert = data?.revert
  if (!sessionID || !revert?.messageID) return
  if (store.items.some((x) => x.sessionID === sessionID && x.boundary.messageID === revert.messageID)) return
  await dbg(`backup start session=${sessionID} boundary=${revert.messageID}`)

  // Deterministic id + exclusive mkdir = atomic cross-TUI dedupe.
  const id = markerID(sessionID, revert.messageID)
  const out = dir(id)
  try {
    await mkdir(out)
  } catch (err: any) {
    if (err?.code === "EEXIST") return
    throw err
  }

  const exported = await ctx.client.experimental.session.export({ sessionID }).catch((err: any) => {
    dbg(`export error: ${errText(err)}`)
    return null
  })
  if (!exported) return
  const transcriptFile = path.join(out, "transcript.json")
  const patchFile = path.join(out, "rollback.patch")
  await writeFile(transcriptFile, JSON.stringify(exported, null, 2))
  const files = (revert.files ?? []) as Array<{ file: string; patch?: string }>
  await writeFile(patchFile, files.map((f) => f.patch || "").filter(Boolean).join("\n"))

  const label = await boundaryLabel(ctx, sessionID, revert.messageID)
  const item: RevertMarker = {
    id,
    sessionID,
    boundary: { messageID: revert.messageID, label, created: Date.now() },
    revertedCount: revert.files?.length ?? 0,
    files: files.map((f) => f.file),
    transcriptFile,
    patchFile,
    createdAt: Date.now(),
    status: "staged",
  }
  await setStore((d) => {
    d.items.unshift(item)
  })
  await writeManifest([item, ...store.items.filter((x) => x.id !== item.id)])
  await dbg(`backup done id=${id}`)
  ctx.ui.toast.show({
    variant: "success",
    title: "Revert backup saved",
    message: `${item.files.length} file(s) · ${out}`,
  })
}

async function boundaryLabel(ctx: any, sessionID: string, messageID: string) {
  try {
    const msg = await ctx.client.session.message.get({ sessionID, messageID })
    if (msg) return labelOf(msg as any)
  } catch {}
  return messageID
}

function labelOf(m: any) {
  const one = String(m.text || m.description || m.content?.find?.((x: any) => x.type === "text")?.text || "")
    .replace(/\s+/g, " ")
    .trim()
  return one ? (one.length > 70 ? one.slice(0, 67) + "..." : one) : `${m.type} ${String(m.id).slice(-8)}`
}

async function markActive(store: Store, setStore: (m: (d: Store) => void) => Promise<void>, data: any) {
  const sessionID: string | undefined = data?.sessionID
  if (!sessionID) return
  let changed = false
  await setStore((d) => {
    for (const it of d.items) {
      if (it.sessionID === sessionID && it.status === "staged") {
        it.status = "active"
        changed = true
      }
    }
  })
  if (changed) await writeManifest(store.items)
  await dbg(`committed session=${sessionID}`)
}

async function discardBackup(store: Store, setStore: (m: (d: Store) => void) => Promise<void>, data: any) {
  const sessionID: string | undefined = data?.sessionID
  if (!sessionID) return
  const victim = store.items.find((x) => x.sessionID === sessionID && x.status === "staged")
  if (!victim) return
  await rm(dir(victim.id), { recursive: true, force: true }).catch(() => undefined)
  await setStore((d) => {
    d.items = d.items.filter((x) => x.id !== victim.id)
  })
  await writeManifest(store.items)
  await dbg(`cleared session=${sessionID} id=${victim.id}`)
}

function markerID(sessionID: string, messageID: string) {
  const hash = createHash("sha1").update(`${sessionID}:${messageID}`).digest("hex").slice(0, 16)
  return `rev_${hash}`
}

function errText(err: any) {
  if (!err) return "unknown error"
  if (typeof err === "string") return err
  if (err?.message) return String(err.message)
  try {
    return JSON.stringify(err)
  } catch {
    return String(err)
  }
}

async function showBackups(ctx: any, store: Store, setStore: (m: (d: Store) => void) => Promise<void>) {
  const route = ctx.ui.router.current()
  const sid = route?.type === "session" ? (route.sessionID as string) : ""
  const scoped = sid ? store.items.filter((x) => x.sessionID === sid) : store.items
  const list = (scoped.length ? scoped : store.items).slice(0, 50)
  if (!list.length) {
    ctx.ui.toast.show({ variant: "info", message: "No revert backups yet" })
    return
  }

  const picked = await ctx.ui.dialog.select({
    title: sid ? "Revert backups (this session)" : "Revert backups",
    placeholder: "Pick a revert point...",
    options: list.map((x) => ({
      title: `↩ ${x.boundary.label}`,
      value: x.id,
      description: `${new Date(x.createdAt).toLocaleString()} · ${x.files.length} file(s) · ${x.status}`,
      category: x.status === "active" ? "Committed" : "Staged",
    })),
    actions: [
      {
        bind: "ctrl+d",
        title: "Delete backup",
        onTrigger: async (id: string) => deleteBackup(ctx, store, setStore, id),
      },
    ],
  })
  if (!picked) return
  const item = store.items.find((x) => x.id === picked)
  if (!item) return

  const action = await ctx.ui.dialog.select({
    title: `Revert point: ${item.boundary.label}`,
    options: [
      { title: "Copy /tmp transcript path", value: "copy", description: item.transcriptFile },
      { title: "Delete backup", value: "delete", description: "remove marker + /tmp files" },
    ],
  })
  if (action === "copy") {
    await ctx.clipboard?.write?.(item.transcriptFile).catch?.(() => undefined)
    ctx.ui.toast.show({ variant: "success", message: "Transcript path copied" })
  }
  if (action === "delete") await deleteBackup(ctx, store, setStore, item.id)
}

async function deleteBackup(ctx: any, store: Store, setStore: (m: (d: Store) => void) => Promise<void>, id: string) {
  const item = store.items.find((x) => x.id === id)
  if (!item) return
  const ok = await ctx.ui.dialog.confirm({
    title: "Delete backup",
    message: `Delete "${item.boundary.label}" and its /tmp files?`,
    label: { confirm: "Delete", cancel: "Cancel" },
  })
  if (ok !== true) return
  await rm(dir(item.id), { recursive: true, force: true }).catch(() => undefined)
  await setStore((d) => {
    d.items = d.items.filter((x) => x.id !== id)
  })
  await writeManifest(store.items.filter((x) => x.id !== id))
  ctx.ui.toast.show({ variant: "success", message: "Backup deleted" })
}
