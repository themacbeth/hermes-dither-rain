"""Dashboard API for the Dither + Rain Desktop page, mounted at /api/plugins/dither-rain.

  GET  /page    the page (one static HTML file, app/maker.html)
  GET  /state   what the page saved last time: settings, the last picture (already shrunk), presets
  POST /state   replace it

The state is one small JSON file under Hermes' plugin-data folder. Nothing else happens on the Python side:
no server, no subprocess, no network.
"""
import json
import os
from pathlib import Path
from typing import Any, Dict

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from hermes_constants import get_hermes_home

router = APIRouter()
_PAGE = Path(__file__).resolve().parent.parent / "app" / "maker.html"
_MAX_STATE = 3 * 1024 * 1024


def _state_file() -> Path:
    return Path(get_hermes_home()) / "plugin-data" / "dither-rain" / "state.json"


class StateBody(BaseModel):
    state: Dict[str, Any]


@router.get("/health")
def health() -> Dict[str, Any]:
    return {"ok": True, "plugin": "dither-rain", "page": _PAGE.is_file()}


@router.get("/page")
def page() -> Dict[str, Any]:
    # read on every call, so a rebuilt page shows up on the next open without restarting Hermes
    try:
        html = _PAGE.read_text(encoding="utf8")
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"cannot read {_PAGE.name}: {exc}")
    return {"html": html, "bytes": len(html.encode("utf8"))}


@router.get("/state")
def get_state() -> Dict[str, Any]:
    f = _state_file()
    try:
        data = json.loads(f.read_text(encoding="utf8"))
    except (OSError, ValueError):
        return {"state": None}
    return {"state": data if isinstance(data, dict) else None}


@router.post("/state")
def put_state(body: StateBody) -> Dict[str, Any]:
    raw = json.dumps(body.state, separators=(",", ":"))
    if len(raw.encode("utf8")) > _MAX_STATE:
        raise HTTPException(status_code=413, detail="state is too large")
    f = _state_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(raw, encoding="utf8")
    os.replace(tmp, f)
    return {"ok": True, "bytes": len(raw)}
