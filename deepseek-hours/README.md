# deepseek-hours

One-line sidebar indicator for DeepSeek peak/off-peak billing.

- Shown only when the current model string contains `deepseek`.
- `● Off Peak Pricing!` (green) — half price.
- `● Peak Pricing!` (yellow) — full price.

Schedule (UTC, from https://api-docs.deepseek.com/quick_start/pricing):

- Peak: 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday.
- Off-peak: all other hours and weekends.

Chinese public holidays are not encoded, so weekday peak windows are shown as peak on those days.

Placement: `cli.json` loads this plugin immediately after `@streetturtle/opencode-current-model` and before `opencode-skills-tui`, so the line appears under the model element and above the skills element. Updates every 60 seconds.
