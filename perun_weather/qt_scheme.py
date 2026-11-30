"""Serve the bundled front end to Qt WebEngine through its own URL scheme.

On Windows, Chromium takes the MIME type of file:// resources from the
registry (HKEY_CLASSES_ROOT\\.css, .js).  When another program has changed
those entries, style sheets and scripts are refused and the window shows only
the bare HTML.  Serving the files ourselves with explicit MIME types avoids
that and behaves the same on every computer.
"""
from __future__ import annotations

from pathlib import Path

from PySide6.QtCore import QBuffer, QByteArray, QIODevice, QUrl
from PySide6.QtWebEngineCore import (
    QWebEngineProfile,
    QWebEngineUrlRequestJob,
    QWebEngineUrlScheme,
    QWebEngineUrlSchemeHandler,
)

SCHEME = b"perun"
HOST = "app"

MIME = {
    ".html": b"text/html; charset=utf-8",
    ".js": b"text/javascript; charset=utf-8",
    ".css": b"text/css; charset=utf-8",
    ".json": b"application/json",
    ".svg": b"image/svg+xml",
    ".png": b"image/png",
    ".txt": b"text/plain; charset=utf-8",
    ".woff2": b"font/woff2",
}


def register_scheme() -> None:
    """Call once before the QApplication is created."""
    scheme = QWebEngineUrlScheme(SCHEME)
    scheme.setSyntax(QWebEngineUrlScheme.Syntax.Host)
    scheme.setFlags(
        QWebEngineUrlScheme.Flag.SecureScheme
        | QWebEngineUrlScheme.Flag.LocalScheme
        | QWebEngineUrlScheme.Flag.LocalAccessAllowed
        | QWebEngineUrlScheme.Flag.CorsEnabled
    )
    QWebEngineUrlScheme.registerScheme(scheme)


class AssetHandler(QWebEngineUrlSchemeHandler):
    def __init__(self, root: Path, parent=None):
        super().__init__(parent)
        self.root = Path(root).resolve()

    def requestStarted(self, job: QWebEngineUrlRequestJob) -> None:
        url = job.requestUrl()
        rel = url.path().lstrip("/")
        try:
            path = (self.root / rel).resolve()
            path.relative_to(self.root)
            if not path.is_file():
                raise FileNotFoundError(rel)
            data = path.read_bytes()
        except (OSError, ValueError):
            job.fail(QWebEngineUrlRequestJob.Error.UrlNotFound)
            return
        buf = QBuffer(job)
        buf.setData(QByteArray(data))
        buf.open(QIODevice.OpenModeFlag.ReadOnly)
        job.reply(MIME.get(path.suffix.lower(), b"application/octet-stream"), buf)


def install(root: Path, profile: QWebEngineProfile | None = None) -> AssetHandler:
    profile = profile or QWebEngineProfile.defaultProfile()
    handler = AssetHandler(root, profile)
    profile.installUrlSchemeHandler(SCHEME, handler)
    return handler


def url_for(rel: str) -> QUrl:
    return QUrl(f"{SCHEME.decode()}://{HOST}/{rel.lstrip('/')}")
