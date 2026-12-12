"""The game's two ports (local TCP, one JSON object per line).

  DATA port (default 47001), game -> listeners. On connect: {"hello": {"seed", "rooms", "buddy": pid}}.
  Then every frame:  {"f": frame, "a": [[l, r, j, i, d], [l, r, j, i, d]], "ev": [...], "s": {...}}
  ("a" = the actions applied to blue and orange this frame; "s" = a compact state).
  Room restarts (R): {"f": frame, "reset": chunk}. Stepping a World(load_level(seed, rooms)) with the
  same actions and resets replays the game exactly (the simulation is deterministic).

  CONTROL port (default 47002), a controller -> the game: drives the buddy.
  {"f": frame, "l": 0/1, "r": 0/1, "j": 0/1, "i": 0/1, "d": 0/1}  plus optional "say": text, "bond": 0..1.
  "f" is the frame the action is meant for. The game waits a few ms for it each frame; an action that
  arrives late is dropped, and the buddy stands still that frame.

Moves: left, right, jump, interact (Action.punch), down (drop through a thin platform).
Interact throws what you hold (a key, a spare energy), punches your partner or a box in front of you, flips a lever, and otherwise waves.
"""
from __future__ import annotations

import json
import select
import socket

from .world import Action

DATA_PORT = 47001
CONTROL_PORT = 47002


def action_to_list(a: Action) -> list:
    return [int(a.left), int(a.right), int(a.jump), int(a.punch), int(a.down)]


def list_to_action(v) -> Action:
    return Action(left=bool(v[0]), right=bool(v[1]), jump=bool(v[2]), punch=bool(v[3]),
                  down=bool(v[4]) if len(v) > 4 else False)


def compact_state(w) -> dict:
    ps = [{"x": round(p.x, 1), "y": round(p.y, 1), "vx": round(p.vx, 2), "vy": round(p.vy, 2),
           "ground": p.on_ground, "facing": p.facing, "energy": round(p.energy, 1),
           "holding": p.holding, "carry": p.carry, "chunk": w.chunk_at(p)} for p in w.players]
    return {"players": ps, "max_chunk": w.max_chunk, "height": round(w.best_height, 1)}


def _server(port: int) -> socket.socket:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(("127.0.0.1", port))
    s.listen(4)
    s.setblocking(False)
    return s


class DataPort:
    """Broadcasts one line per frame to every listener. A new listener first gets the replay so far
    (actions and restarts, no state), so it can rebuild the game. One that can't keep up is dropped."""

    def __init__(self, hello: dict, port: int = DATA_PORT):
        self.srv = _server(port)
        self.hello = (json.dumps({"hello": hello}) + "\n").encode()
        self.clients: list[socket.socket] = []
        self.history: list[bytes] = []

    def _accept(self) -> None:
        while True:
            try:
                c, _ = self.srv.accept()
            except BlockingIOError:
                return
            c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            c.sendall(self.hello + b"".join(self.history))  # blocking: the catch-up must arrive whole
            c.setblocking(False)
            self.clients.append(c)

    def send(self, msg: dict) -> None:
        replay = {k: msg[k] for k in ("f", "a", "reset") if k in msg}
        self.history.append((json.dumps(replay, separators=(",", ":")) + "\n").encode())
        self._accept()
        if not self.clients:
            return
        line = (json.dumps(msg, separators=(",", ":")) + "\n").encode()
        for c in list(self.clients):
            try:
                c.sendall(line)
            except (BlockingIOError, OSError):
                c.close()
                self.clients.remove(c)

    def close(self) -> None:
        for c in self.clients:
            c.close()
        self.srv.close()


class ControlPort:
    """Reads the buddy's actions. latest(frame, wait) -> the Action meant for this frame, or None."""

    def __init__(self, port: int = CONTROL_PORT):
        self.srv = _server(port)
        self.conn: socket.socket | None = None
        self.buf = b""
        self.say, self.bond = "", None

    @property
    def connected(self) -> bool:
        return self.conn is not None

    def _accept(self) -> None:
        try:
            c, _ = self.srv.accept()
        except BlockingIOError:
            return
        if self.conn:
            self.conn.close()
        c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        c.setblocking(False)
        self.conn, self.buf = c, b""

    def latest(self, frame: int, wait: float = 0.0) -> Action | None:
        self._accept()
        if self.conn is None:
            return None
        found = None
        while True:
            try:
                ready, _, _ = select.select([self.conn], [], [], wait if found is None else 0)
            except (OSError, ValueError):
                ready = []
            if not ready:
                return found
            try:
                data = self.conn.recv(65536)
            except BlockingIOError:
                return found
            except OSError:
                data = b""
            if not data:  # the controller went away
                self.conn.close()
                self.conn = None
                return found
            self.buf += data
            *lines, self.buf = self.buf.split(b"\n")
            for ln in lines:
                try:
                    m = json.loads(ln)
                except ValueError:
                    continue
                if "say" in m:
                    self.say = m["say"]
                if "bond" in m:
                    self.bond = m["bond"]
                if m.get("f") == frame:
                    found = Action(left=bool(m.get("l")), right=bool(m.get("r")), jump=bool(m.get("j")),
                                   punch=bool(m.get("i")), down=bool(m.get("d")))
            if found is not None:
                return found

    def close(self) -> None:
        if self.conn:
            self.conn.close()
        self.srv.close()


class Client:
    """For controllers / listeners: connect to the data port (and optionally the control port)."""

    def __init__(self, control: bool = True, host: str = "127.0.0.1", data_port: int = DATA_PORT,
                 control_port: int = CONTROL_PORT):
        self.data = socket.create_connection((host, data_port))
        self.ctl = socket.create_connection((host, control_port)) if control else None
        for c in (self.data, self.ctl):
            if c:
                c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        self.buf, self.backlog, self.closed = b"", [], False
        first = self.poll(None)
        while not first:
            first = self.poll(None)
        self.hello = first[0]["hello"]
        self.backlog = first[1:]

    def poll(self, timeout: float | None = 0.0) -> list:
        """The messages that have arrived (waits up to timeout for the first; None = forever)."""
        out = []
        if self.backlog:
            out, self.backlog = self.backlog, []
            timeout = 0.0
        while True:
            ready, _, _ = select.select([self.data], [], [], timeout)
            if not ready:
                break
            data = self.data.recv(1 << 20)
            if not data:
                self.closed = True
                break
            self.buf += data
            *lines, self.buf = self.buf.split(b"\n")
            out += [json.loads(ln) for ln in lines if ln]
            timeout = 0.0
        return out

    def act(self, frame: int, a: Action, **extra) -> None:
        msg = {"f": frame, "l": int(a.left), "r": int(a.right), "j": int(a.jump), "i": int(a.punch),
               "d": int(a.down), **extra}
        try:
            self.ctl.sendall((json.dumps(msg, separators=(",", ":")) + "\n").encode())
        except OSError:
            self.closed = True
