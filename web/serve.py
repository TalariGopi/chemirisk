"""Serve the CheMiRisk interface locally with caching switched off.

The browser must never reuse a previously downloaded copy of app.js or
index.html, because a stale copy silently presents an older version of the
tool while the files on disk are current.
"""

import http.server
import os
import socketserver
import webbrowser

PORT = 8788


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def send_header(self, keyword, value):
        if keyword == "Last-Modified":
            return
        super().send_header(keyword, value)

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
        url = "http://localhost:%d/index.html" % PORT
        print("  CheMiRisk is running at %s" % url)
        print("  Leave this window open while you use the tool.")
        webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
