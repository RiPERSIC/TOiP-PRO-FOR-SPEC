"""Local 1C HTTP protocol simulator. This is not the 1C platform or accounting software."""
import argparse
import json
import sqlite3
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


CATALOG = [
    {"externalId": "demo-oil", "code": "EX-MAT-1", "name": "Масло моторное (демо 1С)", "unit": "л", "price": 410.50},
    {"externalId": "demo-filter", "code": "EX-MAT-2", "name": "Фильтр масляный (демо 1С)", "unit": "шт", "price": 790},
    {"externalId": "demo-belt", "code": "EX-MAT-3", "name": "Ремень привода (демо 1С)", "unit": "шт", "price": 1250},
    {"externalId": "demo-bearing", "code": "EX-MAT-4", "name": "Подшипник (демо 1С)", "unit": "шт", "price": 1600},
]


class DemoServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, database=":memory:"):
        super().__init__(address, Handler)
        self.lock = threading.Lock()
        self.db = sqlite3.connect(str(database), check_same_thread=False)
        self.db.execute("CREATE TABLE IF NOT EXISTS writeoffs(id TEXT PRIMARY KEY,payload TEXT NOT NULL)")
        self.db.commit()
        self.catalog = json.loads(json.dumps(CATALOG))
        self.mode = "ok"  # Test-only fault injection lives in process memory, not a public HTTP route.

    def reset(self):
        with self.lock:
            self.db.execute("DELETE FROM writeoffs")
            self.db.commit()
        self.mode = "ok"
        self.catalog = json.loads(json.dumps(CATALOG))

    def count(self):
        with self.lock:
            return self.db.execute("SELECT count(*) FROM writeoffs").fetchone()[0]

    def server_close(self):
        super().server_close()
        self.db.close()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, status, value):
        data = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path != "/materials":
            return self.reply(404, {"message": "Unknown route"})
        if self.server.mode == "unavailable":
            return self.reply(503, {"message": "simulated outage"})
        self.reply(200, {"version": "1.0", "materials": self.server.catalog})

    def do_POST(self):
        if self.path != "/writeoffs":
            return self.reply(404, {"message": "Unknown route"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 1024 * 1024:
                raise ValueError("Invalid size")
            body = json.loads(self.rfile.read(size))
            assert body["version"] == "1.0" and isinstance(body["documents"], list)
            assert len(body["documents"]) <= 200
            accepted = []
            # Validate entire batch before recording it. Existing ids with different content are conflicts.
            with self.server.lock:
                for doc in body["documents"]:
                    assert isinstance(doc["id"], str) and 0 < len(doc["id"]) <= 80
                    assert doc["quantity"] > 0 and doc["price"] >= 0
                    payload = json.dumps(doc, sort_keys=True, ensure_ascii=False)
                    previous = self.server.db.execute("SELECT payload FROM writeoffs WHERE id=?", (doc["id"],)).fetchone()
                    if previous and previous[0] != payload:
                        return self.reply(409, {"message": "Document id reused with different content"})
                for doc in body["documents"]:
                    self.server.db.execute("INSERT OR IGNORE INTO writeoffs VALUES(?,?)", (doc["id"], json.dumps(doc, sort_keys=True, ensure_ascii=False)))
                    accepted.append({"id": doc["id"], "remoteId": "1C-" + doc["id"]})
                self.server.db.commit()
            # Simulate the crucial case: remote commit succeeded, but client cannot trust the reply.
            if self.server.mode == "bad_receipt":
                accepted = [{"id": "not-in-this-batch", "remoteId": "invalid"}]
            if self.server.mode == "partial":
                accepted = accepted[:1]
            return self.reply(200, {"version": "1.0", "accepted": accepted})
        except (ValueError, KeyError, TypeError, AssertionError):
            return self.reply(400, {"message": "Invalid exchange document"})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8091)
    parser.add_argument("--database", default="runtime/onec-demo.sqlite")
    args = parser.parse_args()
    Path(args.database).resolve().parent.mkdir(parents=True, exist_ok=True)
    with DemoServer(("127.0.0.1", args.port), args.database) as server:
        print(f"Local 1C simulator: http://127.0.0.1:{server.server_port} (Ctrl+C to stop)", flush=True)
        print("Stores write-off receipts in " + str(Path(args.database).resolve()), flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
