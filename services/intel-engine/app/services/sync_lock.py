"""One sync per target at a time, so overlapping syncs never write the same source twice."""
import asyncio
from typing import Literal

SyncTarget = Literal["docs", "strapi"]

_locks: dict[str, tuple[asyncio.AbstractEventLoop, asyncio.Lock]] = {}


def sync_lock(target: SyncTarget) -> asyncio.Lock:
    """The lock for `target` in the running event loop; a second sync of it waits."""
    loop = asyncio.get_running_loop()
    held = _locks.get(target)
    if held is None or held[0] is not loop:
        held = (loop, asyncio.Lock())
        _locks[target] = held
    return held[1]
