"""Dither + Rain: drop in a picture, get a looping dithered GIF with falling rain. The page lives in Hermes Desktop (sidebar: Dither)."""
from __future__ import annotations

from pathlib import Path

_SKILL = Path(__file__).resolve().parent / "skills" / "dither-rain" / "SKILL.md"


def register(ctx) -> None:
    if _SKILL.exists():
        ctx.register_skill("dither-rain", _SKILL, "Use when someone wants to turn a picture into a looping dithered GIF with rain.")
