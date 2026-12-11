"""Servidor local y API de FinControl Pyme. Solo usa la biblioteca estándar."""
import argparse
from contextlib import closing
from datetime import date
from http import HTTPStatus
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import sqlite3
import time

import auth
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
MAX_BODY = 8 * 1024 * 1024
MAX_AMOUNT = 9_007_199_254_740_991
STATIC = {
    "/": ("index.html", "text/html"),
    "/index.html": ("index.html", "text/html"),
    "/css/styles.css": ("css/styles.css", "text/css"),
    "/js/storage.js": ("js/storage.js", "text/javascript"),
    "/js/reports.js": ("js/reports.js", "text/javascript"),
    "/js/app.js": ("js/app.js", "text/javascript"),
}
SCHEMA = """
CREATE TABLE IF NOT EXISTS movimientos_empresa (
    empresa_id INTEGER NOT NULL REFERENCES empresas(id),
    id TEXT NOT NULL,
    concepto TEXT NOT NULL,
    valor INTEGER NOT NULL CHECK (valor BETWEEN 1 AND 9007199254740991),
    tipo TEXT NOT NULL CHECK (tipo IN ('Ingreso', 'Gasto')),
    fecha TEXT NOT NULL,
    categoria TEXT NOT NULL,
    PRIMARY KEY (empresa_id, id)
);
CREATE TABLE IF NOT EXISTS cuentas_empresa (
    empresa_id INTEGER NOT NULL REFERENCES empresas(id),
    grupo TEXT NOT NULL CHECK (grupo IN ('r', 'p')),
    id TEXT NOT NULL,
    concepto TEXT NOT NULL,
    valor INTEGER NOT NULL CHECK (valor BETWEEN 1 AND 9007199254740991),
    tercero TEXT NOT NULL,
    vencimiento TEXT NOT NULL,
    estado TEXT NOT NULL CHECK (estado IN ('Pendiente', 'Pagada')),
    fecha_pago TEXT CHECK (fecha_pago IS NULL OR estado = 'Pagada'),
    PRIMARY KEY (empresa_id, grupo, id)
);
"""


def required_text(value, field):
    if not isinstance(value, str) or not value.strip() or "\x00" in value:
        raise ValueError(f"El campo {field} debe contener texto.")
    # SQLite almacena texto Unicode válido.
    value.encode("utf-8")
    return value


def valid_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Usa una fecha en formato AAAA-MM-DD.")
    date.fromisoformat(value)
    return value


def validate(data):
    if not isinstance(data, dict):
        raise ValueError("Faltan las listas de registros.")
    movements, accounts = [], []
    for key in ("m", "r", "p"):
        if not isinstance(data.get(key), list):
            raise ValueError("Faltan las listas de registros.")
        ids = set()
        for record in data[key]:
            if not isinstance(record, dict):
                raise ValueError("Hay un registro inválido.")
            identifier = required_text(record.get("id"), "id")
            concept = required_text(record.get("concept"), "concepto")
            amount = record.get("amount")
            if identifier in ids or type(amount) is not int or not 1 <= amount <= MAX_AMOUNT:
                raise ValueError("Hay identificadores duplicados o valores en pesos inválidos.")
            ids.add(identifier)
            if key == "m":
                movement_type = record.get("type")
                if movement_type not in ("Ingreso", "Gasto"):
                    raise ValueError("El tipo de movimiento es inválido.")
                movements.append((
                    identifier, concept, amount, movement_type,
                    valid_date(record.get("date")), required_text(record.get("cat"), "categoría"),
                ))
            else:
                status = record.get("status")
                if status not in ("Pendiente", "Pagada"):
                    raise ValueError("El estado de la cuenta es inválido.")
                paid_on = record.get("paidOn")
                if paid_on is not None:
                    paid_on = valid_date(paid_on)
                    if status != "Pagada":
                        raise ValueError("Solo las cuentas pagadas pueden tener fecha de pago.")
                accounts.append((
                    key, identifier, concept, amount, required_text(record.get("name"), "tercero"),
                    valid_date(record.get("due")), status, paid_on,
                ))
    return movements, accounts


class Database:
    def __init__(self, path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        with closing(self.connect()) as connection:
            connection.executescript(auth.SCHEMA + SCHEMA)
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                columns = {column["name"] for column in connection.execute("PRAGMA table_info(cuentas_empresa)")}
                if "fecha_pago" not in columns:
                    connection.execute(
                        "ALTER TABLE cuentas_empresa ADD COLUMN fecha_pago TEXT "
                        "CHECK (fecha_pago IS NULL OR estado = 'Pagada')"
                    )

    def connect(self):
        connection = sqlite3.connect(self.path, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    def session(self, token):
        with closing(self.connect()) as connection:
            return connection.execute("""
                SELECT empresas.id, empresas.nombre, sesiones.vence
                FROM sesiones JOIN empresas ON empresas.id = sesiones.empresa_id
                WHERE sesiones.token_hash = ? AND sesiones.vence > ?
            """, (auth.token_hash(token), int(time.time()))).fetchone()

    def logout(self, token):
        with closing(self.connect()) as connection, connection:
            connection.execute("DELETE FROM sesiones WHERE token_hash = ?", (auth.token_hash(token),))

    @staticmethod
    def revision(connection, company_id):
        return connection.execute(
            "SELECT revision FROM empresas WHERE id = ?", (company_id,),
        ).fetchone()[0]

    def claim_legacy(self, email):
        with closing(self.connect()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            company = connection.execute(
                "SELECT id FROM empresas WHERE correo = ?", (auth.email_address(email),),
            ).fetchone()
            if not company:
                raise ValueError("Registra primero la empresa con ese correo.")
            company_id = company["id"]
            tables = {
                "movimientos": "id, concepto, valor, tipo, fecha, categoria",
                "cuentas": "grupo, id, concepto, valor, tercero, vencimiento, estado",
            }
            existing = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            count = 0
            for table, columns in tables.items():
                if connection.execute(f"SELECT 1 FROM {table}_empresa WHERE empresa_id = ?", (company_id,)).fetchone():
                    raise ValueError("La empresa debe estar vacía para migrar la base anterior.")
                if table in existing:
                    count += connection.execute(
                        f"INSERT INTO {table}_empresa (empresa_id, {columns}) SELECT ?, {columns} FROM {table}",
                        (company_id,),
                    ).rowcount
                    connection.execute(f"DELETE FROM {table}")
            if count:
                connection.execute("UPDATE empresas SET revision = revision + 1 WHERE id = ?", (company_id,))
            return count

    def read(self, company_id):
        with closing(self.connect()) as connection:
            connection.execute("BEGIN")
            revision = self.revision(connection, company_id)
            movements = connection.execute("""
                SELECT id, concepto AS concept, valor AS amount, tipo AS type,
                       fecha AS date, categoria AS cat
                FROM movimientos_empresa WHERE empresa_id = ? ORDER BY rowid
            """, (company_id,))
            data = {"m": [dict(row) for row in movements], "r": [], "p": []}
            for row in connection.execute("""
                SELECT grupo, id, concepto AS concept, valor AS amount, tercero AS name,
                       vencimiento AS due, estado AS status, fecha_pago AS paidOn
                FROM cuentas_empresa WHERE empresa_id = ? ORDER BY rowid
            """, (company_id,)):
                account = dict(row)
                data[account.pop("grupo")].append(account)
            return {"revision": revision, "data": data}

    def save(self, company_id, expected, data):
        movements, accounts = validate(data)
        with closing(self.connect()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            if expected != self.revision(connection, company_id):
                return None
            paid = {
                (row["grupo"], row["id"]): tuple(row)
                for row in connection.execute("""
                    SELECT grupo, id, concepto, valor, tercero, vencimiento, estado, fecha_pago
                    FROM cuentas_empresa WHERE empresa_id = ? AND estado = 'Pagada'
                """, (company_id,))
            }
            proposed = {(row[0], row[1]): row for row in accounts}
            if any(proposed.get(key) != row for key, row in paid.items()):
                raise ValueError("Las cuentas pagadas están protegidas. El cambio o respaldo debe conservarlas intactas.")
            connection.execute("DELETE FROM movimientos_empresa WHERE empresa_id = ?", (company_id,))
            connection.execute("DELETE FROM cuentas_empresa WHERE empresa_id = ? AND estado = 'Pendiente'", (company_id,))
            connection.executemany(
                "INSERT INTO movimientos_empresa (empresa_id, id, concepto, valor, tipo, fecha, categoria) VALUES (?, ?, ?, ?, ?, ?, ?)",
                ((company_id, *row) for row in movements),
            )
            connection.executemany(
                "INSERT INTO cuentas_empresa (empresa_id, grupo, id, concepto, valor, tercero, vencimiento, estado, fecha_pago) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                ((company_id, *row) for key, row in proposed.items() if key not in paid),
            )
            connection.execute("UPDATE empresas SET revision = revision + 1 WHERE id = ?", (company_id,))
            return expected + 1


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, content_type, cookie=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; object-src 'none'; frame-ancestors 'none'")
        if cookie is not None:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def json_reply(self, status, payload, cookie=None):
        self.reply(status, json.dumps(payload).encode("utf-8"), "application/json", cookie)

    def error(self, status, message):
        self.json_reply(status, {"error": message})

    def is_local(self):
        port = self.server.server_port
        hosts = {f"localhost:{port}", f"127.0.0.1:{port}"}
        if port == 80:
            hosts.update({"localhost", "127.0.0.1"})
        host = self.headers.get("Host", "").lower()
        origin = self.headers.get("Origin")
        if host in hosts and (origin is None or origin == f"http://{host}"):
            return True
        self.error(HTTPStatus.FORBIDDEN, "Usa la dirección local indicada al iniciar la aplicación.")
        return False

    def cookie_name(self):
        return f"{auth.COOKIE}_{self.server.server_port}"

    def token(self):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", "")).get(self.cookie_name())
            if cookie and re.fullmatch(r"[A-Za-z0-9_-]{43}", cookie.value):
                return cookie.value
        except CookieError:
            pass
        return ""

    def company(self):
        company = self.server.database.session(self.token())
        if company is None:
            self.error(HTTPStatus.UNAUTHORIZED, "Inicia sesión para acceder a los datos.")
        return company

    def read_json(self, limit):
        if self.headers.get_content_type() != "application/json":
            self.error(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "Envía los datos como JSON.")
            return None
        length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,10}", length) or int(length) == 0:
            self.error(HTTPStatus.BAD_REQUEST, "El cuerpo de la solicitud está vacío o es inválido.")
            return None
        if int(length) > limit:
            self.error(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "La solicitud supera el tamaño permitido.")
            return None
        try:
            payload = json.loads(self.rfile.read(int(length)))
        except (ValueError, RecursionError):
            payload = None
        if not isinstance(payload, dict):
            self.error(HTTPStatus.BAD_REQUEST, "El contenido JSON es inválido.")
            return None
        return payload

    def do_POST(self):
        if not self.is_local():
            return
        route = urlsplit(self.path).path
        if route not in ("/api/register", "/api/login", "/api/logout"):
            self.error(HTTPStatus.NOT_FOUND, "Recurso no encontrado.")
            return
        payload = self.read_json(4096)
        if payload is None:
            return
        try:
            if route == "/api/logout":
                self.server.database.logout(self.token())
                token, age = "", 0
            else:
                token = auth.authenticate(self.server.database.connect, payload, route == "/api/register", self.token())
                age = auth.SESSION_SECONDS
        except (ValueError, UnicodeError) as error:
            self.error(HTTPStatus.BAD_REQUEST, str(error))
            return
        except PermissionError as error:
            self.error(HTTPStatus.UNAUTHORIZED, str(error))
            return
        except sqlite3.Error:
            self.error(HTTPStatus.SERVICE_UNAVAILABLE, "No se pudo acceder a SQLite.")
            return
        cookie = f"{self.cookie_name()}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}"
        self.json_reply(HTTPStatus.OK, {"ok": True}, cookie)

    def do_GET(self):
        if not self.is_local():
            return
        route = urlsplit(self.path).path
        if route == "/api/data":
            try:
                company = self.company()
                if company is None:
                    return
                result = self.server.database.read(company["id"])
                result["company"] = dict(company)
            except sqlite3.Error:
                self.error(HTTPStatus.SERVICE_UNAVAILABLE, "No se pudo leer la base SQLite.")
                return
            self.json_reply(HTTPStatus.OK, result)
        elif route in STATIC:
            filename, content_type = STATIC[route]
            self.reply(HTTPStatus.OK, (ROOT / filename).read_bytes(), content_type)
        else:
            self.error(HTTPStatus.NOT_FOUND, "Recurso no encontrado.")

    def do_PUT(self):
        if not self.is_local():
            return
        if urlsplit(self.path).path != "/api/data":
            self.error(HTTPStatus.NOT_FOUND, "Recurso no encontrado.")
            return
        try:
            company = self.company()
            if company is None:
                return
            payload = self.read_json(MAX_BODY)
            if payload is None:
                return
            if type(payload.get("companyId")) is not int or payload["companyId"] != company["id"]:
                self.error(HTTPStatus.CONFLICT, "La empresa activa cambió. Recarga antes de continuar.")
                return
            if type(payload.get("revision")) is not int or payload["revision"] < 0:
                raise ValueError("La revisión de los datos es inválida.")
            revision = self.server.database.save(company["id"], payload["revision"], payload.get("data"))
        except (json.JSONDecodeError, UnicodeError, RecursionError):
            self.error(HTTPStatus.BAD_REQUEST, "El contenido JSON es inválido.")
            return
        except ValueError as error:
            self.error(HTTPStatus.BAD_REQUEST, str(error))
            return
        except sqlite3.Error:
            self.error(HTTPStatus.SERVICE_UNAVAILABLE, "No se pudo guardar en SQLite. Intenta de nuevo.")
            return
        if revision is None:
            self.error(HTTPStatus.CONFLICT, "Los datos cambiaron en otra pestaña. Recarga antes de continuar.")
            return
        self.json_reply(HTTPStatus.OK, {"revision": revision})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", type=Path, default=ROOT / "data" / "fincontrol.sqlite3")
    parser.add_argument("--migrar-a", metavar="CORREO", help="traslada los registros de la versión SQLite anterior")
    args = parser.parse_args()
    database = Database(args.db.resolve())
    if args.migrar_a:
        try:
            count = database.claim_legacy(args.migrar_a)
        except (ValueError, sqlite3.Error) as error:
            parser.exit(1, f"No se pudo migrar: {error}\n")
        print(f"Registros migrados: {count}")
        return
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.database = database
        print(f"FinControl Pyme en http://localhost:{server.server_port}", flush=True)
        print(f"Base de datos: {server.database.path}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
