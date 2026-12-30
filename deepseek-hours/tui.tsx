/** @jsxImportSource @opentui/solid */
/**
 * deepseek-hours — sidebar indicator for DeepSeek peak/off-peak billing.
 *
 * Peak (full price): 01:00-04:00 and 06:00-10:00 UTC, Monday-Friday.
 * Off-peak (half price): all other hours, weekends, and Chinese public holidays.
 * Source: https://api-docs.deepseek.com/quick_start/pricing
 *
 * Renders one line only when the current model string contains "deepseek".
 */
import { createMemo, createSignal, onCleanup, Show } from "solid-js"
import { Plugin, usePlugin } from "@opencode/plugin/tui"
import type { ColorInput } from "@opentui/core"

const OFF_PEAK_FALLBACK = "#c3e88d"
const PEAK_FALLBACK = "#ffcb6b"

function isPeakUtc(now: Date): boolean {
  const day = now.getUTCDay()
  if (day === 0 || day === 6) return false
  const hour = now.getUTCHours()
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10)
}

function resolveColor(theme: unknown, path: string, fallback: string): ColorInput {
  const value = path
    .split(".")
    .reduce<unknown>((acc, key) => (acc as Record<string, unknown> | undefined)?.[key], theme)
  if (typeof value === "string" && value.length > 0) return value
  if (value && typeof value === "object" && "buffer" in value) return value as ColorInput
  return fallback
}

function DeepseekHours() {
  const context = usePlugin()
  const [now, setNow] = createSignal(Date.now())
  const timer = setInterval(() => setNow(Date.now()), 60_000)
  onCleanup(() => clearInterval(timer))

  const modelText = createMemo(() => {
    const current = context.ui.model.current()
    const route = context.ui.router.current()
    const session = route.type === "session" ? context.data.session.get(route.sessionID) : undefined
    return [
      current?.providerID,
      current?.modelID,
      current?.variant,
      session?.model?.providerID,
      session?.model?.id,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
  })

  const visible = createMemo(() => modelText().includes("deepseek"))
  const peak = createMemo(() => isPeakUtc(new Date(now())))

  return (
    <Show when={visible()}>
      <box flexDirection="row">
        <text
          fg={resolveColor(
            context.theme,
            peak() ? "text.feedback.warning.base" : "text.feedback.success.base",
            peak() ? PEAK_FALLBACK : OFF_PEAK_FALLBACK,
          )}
        >
          {peak() ? "● Peak Pricing!" : "● Off Peak Pricing!"}
        </text>
      </box>
    </Show>
  )
}

export default Plugin.define({
  id: "deepseek-hours",
  setup(context) {
    // Claimed immediately after @streetturtle/opencode-current-model in cli.json,
    // so this line sits under the model element and above the skills element.
    context.ui.slot({
      append: "sidebar.content",
      render: () => <DeepseekHours />,
    })
  },
})
