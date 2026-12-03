import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "wxt"

// See https://wxt.dev/api/config.html
export default defineConfig({
  manifest: {
    name: "Inbox Triage",
    description: "Clean unread email triage side panel for Gmail.",
    permissions: ["tabs", "sidePanel", "storage", "scripting", "cookies"],
    host_permissions: [
      "https://mail.google.com/*",
      "https://generativelanguage.googleapis.com/*"
    ],
    action: {
      default_title: "Inbox Triage"
    },
    side_panel: {
      default_path: "sidepanel.html"
    }
  },
  vite: () => ({
    plugins: [...tailwindcss()] as never,
    build: {
      rollupOptions: {
        onwarn(warning, warn) {
          if (warning.code === "MODULE_LEVEL_DIRECTIVE") return
          warn(warning)
        }
      }
    }
  })
})
