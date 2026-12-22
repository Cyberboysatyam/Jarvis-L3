"""Launch JARVIS in a local app window. Python 3.10+, standard library."""
import argparse
import ctypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import sys
import threading
import time

# Allows "python -I" to import only the application and standard library here.
ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from core import Assistant
import desktop
from desktop import Problem

WEB = ROOT / 'web'
MIME = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.ttf': 'font/ttf'}
ASSETS = {'/' + f.relative_to(WEB).as_posix(): f for f in WEB.rglob('*')
          if f.is_file() and f.suffix in MIME}
ASSETS['/'] = WEB / 'index.html'
MAX_BODY = 4_500_000


class Server(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True

    def __init__(self, assistant):
        super().__init__(('127.0.0.1', 0), Handler)
        self.assistant = assistant
        self.addr = '127.0.0.1:' + str(self.server_port)
        self.origin = 'http://' + self.addr
        self.token = secrets.token_urlsafe(32)
        self.address = self.origin + '/#' + self.token
        self.last = time.monotonic()
        self.close_after = None
        self.page = None

    def handle_error(self, request, client_address):
        # Requests can contain personal information. Never log bodies or tracebacks.
        pass

    def service_actions(self):
        now = time.monotonic()
        if (self.close_after and now > self.close_after) or now - self.last > 245:
            if not getattr(self, 'stopping', False):
                self.stopping = True
                threading.Thread(target=self.shutdown, daemon=True).start()


class Handler(BaseHTTPRequestHandler):
    server_version = 'Jarvis'
    sys_version = ''

    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *a):
        pass

    def out(self, status, value, mime=None):
        if mime is None:
            mime = 'application/json; charset=utf-8'
            value = json.dumps(value, ensure_ascii=True, allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(value)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()')
        self.send_header('Content-Security-Policy',
                         "default-src 'none'; connect-src 'self'; script-src 'self'; font-src 'self'; "
                         "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; "
                         "object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(value)

    def do_GET(self):
        if self.headers.get('Host') != self.server.addr:
            return self.out(403, {})
        f = ASSETS.get(self.path)
        if not f:
            return self.out(404, {})
        return self.out(200, f.read_bytes(), MIME[f.suffix])

    def do_POST(self):
        server = self.server
        if (self.headers.get('Host') != server.addr or self.headers.get('Origin') != server.origin or
                self.headers.get_content_type() != 'application/json' or
                not secrets.compare_digest(self.headers.get('X-Jarvis', '').encode(), server.token.encode()) or
                not self.path.startswith('/api/')):
            return self.out(403, {'error': 'This session is not active. Reopen JARVIS from the launcher.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= MAX_BODY:
                return self.out(413, {'error': 'Request too large. Choose a smaller file.'})
            params = json.loads(self.rfile.read(length))
            if not isinstance(params, dict):
                raise ValueError
            server.last = time.monotonic()
            route = self.path[5:]
            if route == 'leave':
                if server.page == params.get('page'):
                    server.close_after = server.last + 7
                result = {}
            elif route == 'exit':
                server.close_after = server.last + .4
                result = {}
            else:
                if route == 'state':
                    server.page = params.get('page')
                    server.close_after = None
                result = server.assistant.api(route, params)
        except Problem as exc:
            return self.out(400, {'error': str(exc)})
        except (ValueError, TypeError, KeyError, RecursionError, OverflowError):
            return self.out(400, {'error': 'Invalid request. Check your input.'})
        except Exception:
            return self.out(500, {'error': 'This operation failed. Check storage or restart JARVIS.'})
        self.out(200, result)


def data_path():
    root = Path(os.getenv('LOCALAPPDATA', str(Path.home() / 'AppData/Local'))) if desktop.WINDOWS else Path.home() / '.local/share'
    return root / 'JarvisL3'


def main():
    parser = argparse.ArgumentParser(description='JARVIS desktop assistant')
    parser.add_argument('--data', type=Path, default=data_path())
    parser.add_argument('--no-window', action='store_true', help='For local testing only. Prints a private launch URL.')
    args = parser.parse_args()
    with Server(Assistant(args.data)) as server:
        if args.no_window:
            print(server.address, flush=True)
        else:
            desktop.desktop_window(server.address)
        try:
            server.serve_forever(poll_interval=.4)
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        if desktop.WINDOWS:
            ctypes.windll.user32.MessageBoxW(None,
                'Could not start JARVIS. Extract the full ZIP to a writable folder and run Check.cmd.\n' + str(exc),
                'Jarvis desktop', 16)
        raise
