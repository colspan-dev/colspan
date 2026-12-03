# Colspan iframe example

This example embeds the Colspan editor in a static page. The host keeps two email drafts in its own browser storage and can export the active email as HTML.

## Run locally

From the editor repository root, build and serve Colspan.

```sh
pnpm build
pnpm preview --port 4173 --strictPort
```

In a second terminal at the same root, serve the host example.

```sh
python3 -m http.server 4174 --bind 127.0.0.1 --directory examples/embed-host
```

Open [the host at localhost:4174](http://localhost:4174/). The iframe loads [the editor at localhost:4173](http://localhost:4173/). Opening the example via `file://` gives it an opaque origin, which the editor rejects.

## Try it

1. Open email A, edit the text and a padding value, then select **Save JSON**. Open email B, make different edits, and save it.
2. Reload the host. Open A and B in turn to verify the two drafts. After opening B, press Cmd/Ctrl+Z in the editor canvas to check that the history starts with B.
3. Choose **Export HTML**, then **Copy HTML**. The result is displayed as source in a read-only field.
4. To test saving while a numeric field still has focus, run `embedExample.save(5000)` in the host console and return to the iframe immediately. Change a padding input during the five-second delay and leave it focused. To test changing emails with an active numeric scrub, use `embedExample.open('emailB', 5000)` and start a drag in A before the delay ends. To test exporting while a field remains focused, use `embedExample.exportHtml(5000)`.
5. With an inline text editor active, run `embedExample.loadInvalid(5000)` in the host console and return to the inline editor before the delay ends. The host reports `INVALID_TEMPLATE`. The iframe still shows the current email and the inline editing session stays open. Use `embedExample.open('emailA', 5000)` to check that a valid load ends the session and opens the other draft.
6. Open [the host with a mismatched origin](http://localhost:4174/?targetOrigin=http%3A%2F%2Flocalhost%3A9999) or [with an empty origin](http://localhost:4174/?targetOrigin=). Both attempts time out. Select **Reconnect** to make a new attempt with the actual host origin.
7. With A open, run `embedExample.save(5000)` in the host console and reload only the editor iframe, for example by assigning its current `src` back to it. Verify the host clears the selection and waits for you to reopen an email. Reopen A and confirm that the previous draft is still present.

## Self-hosting

Set `editorUrl` in `index.html` to the URL of your deployed Colspan editor, including its base path where applicable. Serve the host and editor over HTTPS in production. Pass the exact host origin as `targetOrigin` in the iframe URL, and verify both `event.origin` and `event.source` when receiving messages. Send commands only to the exact editor origin.

Configure the editor server's `Content-Security-Policy` response header to allow the host. For a host at `https://mail.example.com`, set `frame-ancestors https://mail.example.com` on the editor's iframe document. Ensure its `X-Frame-Options` header permits the intended cross-origin frame.

The protocol uses the namespace `colspan-embed` and version `1`. Wait for `ready`, then send commands with a unique `requestId`. Match each response by its request ID and result type.

| Command | Request payload | Success payload |
| --- | --- | --- |
| `loadTemplate` | `{ template }`, as a TemplateExportV1 object or its JSON string | `{}` |
| `getTemplate` | Optional `{ title }` | `{ template, json }` from the same snapshot |
| `exportHtml` | — | `{ html }` |

On error, a result carries `ok: false` and `error` with a code, message, and optional validation issues. Save the draft only after receiving a valid successful `getTemplate:result`.
