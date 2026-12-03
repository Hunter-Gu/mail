export default defineContentScript({
  matches: ["https://mail.google.com/*"],
  runAt: "document_start",
  world: "MAIN",
  main() {
    const win = window as Window & { __inboxTriageNetLoaded?: boolean }
    if (win.__inboxTriageNetLoaded) return
    win.__inboxTriageNetLoaded = true

    const origOpen = XMLHttpRequest.prototype.open
    const origSend = XMLHttpRequest.prototype.send

    XMLHttpRequest.prototype.open = function (
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      ;(this as XMLHttpRequest & { __triageUrl?: string }).__triageUrl =
        String(url)
      return (origOpen as (...args: unknown[]) => unknown).apply(this, [
        method,
        url,
        ...rest
      ])
    }

    XMLHttpRequest.prototype.send = function (
      body?: Document | XMLHttpRequestBodyInit | null
    ) {
      this.addEventListener("loadend", () => {
        const url =
          (this as XMLHttpRequest & { __triageUrl?: string }).__triageUrl ||
          this.responseURL ||
          ""
        if (!/\/sync\/u\/\d+\/i\/(bv|fd|s)(?:[/?#]|$)/.test(url)) return
        if (this.status !== 200) return

        const text =
          typeof this.responseText === "string" ? this.responseText : ""
        if (!text) return

        window.postMessage(
          {
            source: "inbox-triage-net",
            hash: window.location.hash || "#inbox",
            text
          },
          "*"
        )
      })
      return origSend.call(this, body)
    }
  }
})
