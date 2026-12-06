name: update
on:
  schedule:
    - cron: "*/15 * * * *"
    - cron: "0 0 * * *"
    - cron: "0 6 * * *"
    - cron: "0 12 * * *"
    - cron: "0 16 * * *"
  workflow_dispatch:
    inputs:
      brief:
        description: "morning / night / gk / none"
        default: "none"
permissions:
  contents: write
concurrency:
  group: update
  cancel-in-progress: false
jobs:
  run:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: node scripts/fetch.mjs
      - name: Brief
        env:
          GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
          TG_BOT_TOKEN: ${{ secrets.TG_BOT_TOKEN }}
          TG_CHAT_ID: ${{ secrets.TG_CHAT_ID }}
        run: |
          B="${{ github.event.inputs.brief }}"
          [ "${{ github.event.schedule }}" = "0 0 * * *" ] && B=morning
          [ "${{ github.event.schedule }}" = "0 16 * * *" ] && B=night
          if [ "$B" = "morning" ] || [ "$B" = "night" ]; then
            node scripts/summarize.mjs $B || true
            node scripts/telegram.mjs $B || true
          fi
          case "${{ github.event.schedule }}" in "0 0 * * *"|"0 6 * * *"|"0 12 * * *"|"0 16 * * *") B=gk;; esac
          [ "${{ github.event.inputs.brief }}" = "gk" ] && B=gk
          if [ "$B" = "gk" ] || [ "$B" = "morning" ] || [ "$B" = "night" ]; then node scripts/gk.mjs || true; fi
      - name: Save
        run: |
          git config user.name "news-bot"; git config user.email "bot@users.noreply.github.com"
          git add data
          git diff --cached --quiet || (git commit -m "update" && git pull --rebase && git push)
