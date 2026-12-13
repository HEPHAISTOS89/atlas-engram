"""Run the prebuilt local app; no package installation, API or hosting account."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import hashlib
import http.client
import sys
import webbrowser

root = Path(__file__).resolve().parent / "app"
host, port = "127.0.0.1", 4379
url = f"http://{host}:{port}/"
if not (root / "index.html").is_file():
    sys.exit("Keep the app directory next to run.py.")

class Atlas(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs":"text/javascript",
                      ".js":"text/javascript", ".wasm":"application/wasm", ".woff2":"font/woff2"}
    def list_directory(self, path):
        self.send_error(404)
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()
    def log_message(self, *args):
        pass

def same_build():
    conn = http.client.HTTPConnection(host,port,timeout=1)
    try:
        conn.request("GET","/index.html")
        reply = conn.getresponse()
        return reply.status == 200 and hashlib.sha256(reply.read(65536)).digest() == hashlib.sha256((root/"index.html").read_bytes()).digest()
    except (OSError,http.client.HTTPException):
        return False
    finally:
        conn.close()

def show():
    print(url, flush=True)
    if "--no-browser" not in sys.argv:
        webbrowser.open(url)

try:
    server = ThreadingHTTPServer((host,port),partial(Atlas,directory=str(root)))
except OSError:
    if same_build():
        show()
        sys.exit(0)
    sys.exit("The local port 4379 is busy. Stop the other preview and try again.")
with server:
    print("Tracefold   /   Ctrl+C to stop", flush=True)
    show()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
