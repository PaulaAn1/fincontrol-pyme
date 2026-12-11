"""Credenciales y sesiones locales de FinControl Pyme."""
import hashlib
import hmac
import re
import secrets
import time
from contextlib import closing

COOKIE = "fincontrol_session"
SESSION_SECONDS = 8 * 60 * 60
SCHEMA = """
CREATE TABLE IF NOT EXISTS empresas (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    correo TEXT NOT NULL UNIQUE,
    salt BLOB NOT NULL,
    clave_hash BLOB NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sesiones (
    token_hash TEXT PRIMARY KEY,
    empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    vence INTEGER NOT NULL
);
"""


def email_address(value):
    return value.strip().lower() if isinstance(value, str) else ""


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 600_000)


def token_hash(token):
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def authenticate(connect, payload, register, previous_token):
    email = email_address(payload.get("email"))
    password = payload.get("password")
    if (len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or
            not isinstance(password, str) or not 1 <= len(password) <= 128):
        raise ValueError("Ingresa un correo y una contraseña válidos.")
    if register:
        name = payload.get("name")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100 or not 10 <= len(password):
            raise ValueError("Ingresa el nombre de la empresa y una contraseña de al menos 10 caracteres.")
        salt = secrets.token_bytes(16)
        digest = password_hash(password, salt)
    else:
        with closing(connect()) as connection:
            user = connection.execute(
                "SELECT id, salt, clave_hash FROM empresas WHERE correo = ?", (email,),
            ).fetchone()
        digest = password_hash(password, user["salt"] if user else bytes(16))
        if not hmac.compare_digest(digest, user["clave_hash"] if user else bytes(32)) or not user:
            raise PermissionError("Correo o contraseña incorrectos.")

    token = secrets.token_urlsafe(32)
    now = int(time.time())
    with closing(connect()) as connection, connection:
        if register:
            cursor = connection.execute(
                "INSERT INTO empresas (nombre, correo, salt, clave_hash) VALUES (?, ?, ?, ?) ON CONFLICT(correo) DO NOTHING",
                (name.strip(), email, salt, digest),
            )
            if not cursor.rowcount:
                raise ValueError("Ese correo ya tiene una cuenta. Inicia sesión.")
            company_id = cursor.lastrowid
        else:
            company_id = user["id"]
        connection.execute("DELETE FROM sesiones WHERE vence <= ? OR token_hash = ?", (now, token_hash(previous_token)))
        connection.execute(
            "INSERT INTO sesiones VALUES (?, ?, ?)", (token_hash(token), company_id, now + SESSION_SECONDS),
        )
    return token
