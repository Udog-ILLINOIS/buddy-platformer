import sys
sys.dont_write_bytecode = True
sys.path.insert(0, "/Users/emcphilliamy/Desktop/University_of_Illinois/Classes/CS_Assignments/CS441/finalProject/src")
from buddy_platformer import chunks
from buddy_platformer.chunks import CB


def mail_slot() -> CB:
    b = CB("mail_slot", 9, 0.0).slab((11, 13), fill="Z").landing()
    b.hline(5, 1, 3).put(2, 4, "K")
    b.hline(5, 4, 10, "B").hline(7, 5, 6, "B")
    b.vline(7, 1, 3, "H")
    b.hline(6, 19, 22).hline(4, 14, 18).hline(2, 10, 14)
    b.spawn = [(7, 7), (19, 7)]
    b.recipe = [
        {"blue": ("go", [(5, 6), (4, 4)]), "orange": ("go", [(20, 5), (16, 3), (12, 1)])},
        {"blue": ("grab",), "orange": ("hold",)},
        {"blue": ("throw",), "orange": ("catch",)},
        {"blue": ("go", [(9, 4), (15, 3), (13, 1), (14, -1)]), "orange": ("go", [(10, -1)])},
    ]
    return b


def stool() -> CB:
    b = CB("stool", 10, 0.1).slab().landing()
    b.hline(5, 2, 7, "O").put(2, 4, "r")
    b.hline(7, 8, 10, ":")
    b.hline(5, 11, 16).put(15, 4, "T").put(15, -1, "t")
    b.spawn = [(4, 8), (7, 8)]
    b.recipe = [
        {"blue": ("base", (4, 8)), "orange": ("go", [(6, 8)])},
        {"blue": ("base", (4, 8)), "orange": ("boost", (4, 4))},
        {"blue": ("hold",), "orange": ("go", [(2, 4)])},
        {"blue": ("go", [(9, 6), (13, 4)]), "orange": ("hold",)},
        {"blue": ("enter", (15, 4)), "orange": ("go", [(12, 4)])},
        {"blue": ("hold",), "orange": ("enter", (15, 4))},
    ]
    return b


def trust_bridge() -> CB:
    b = CB("trust_bridge", 11, 0.2).slab().landing()
    b.hline(8, 1, 3).hline(6, 4, 6)
    b.hline(5, 1, 3, "B").put(1, 4, "r")
    b.hline(5, 7, 8).hline(5, 9, 17, ":").hline(5, 18, 24)
    b.hline(7, 9, 17, "^")
    b.put(23, 4, "r").put(20, 4, "T").put(20, -1, "t")
    b.spawn = [(2, 9), (5, 9)]
    b.recipe = [
        {"blue": ("go", [(2, 7), (5, 5), (1, 4)]), "orange": ("go", [(2, 7), (5, 5), (7, 4)])},
        {"blue": ("hold",), "orange": ("go", [(12, 4), (23, 4)])},
        {"blue": ("go", [(7, 4), (13, 4), (18, 4)]), "orange": ("hold",)},
        {"blue": ("enter", (20, 4)), "orange": ("hold",)},
        {"blue": ("hold",), "orange": ("enter", (20, 4))},
    ]
    return b


def window() -> CB:
    b = CB("window", 11, 0.3).slab().landing()
    b.hline(6, 1, 24, "#").put(11, 6, "G").put(12, 6, "G")
    b.hline(8, 11, 12)
    b.hline(9, 1, 2).put(1, 8, "K").put(4, 9, "g").put(13, 5, "g")
    b.put(21, 5, "D").put(21, -1, "t")
    b.spawn = [(6, 9), (12, 9)]
    b.recipe = [
        {"A": ("go", [(4, 9)]), "B": ("go", [(11, 7), (13, 5)])},
        {"A": ("grab",), "B": ("hold",)},
        {"A": ("go", [(11, 9)]), "B": ("hold",)},
        {"A": ("throw",), "B": ("catch",)},
        {"A": ("go", [(12, 7), (10, 5)]), "B": ("hold",)},
        {"A": ("hold",), "B": ("enter", (21, 5))},
        {"A": ("enter", (21, 5)), "B": ("hold",)},
    ]
    return b


def relay() -> CB:
    b = CB("relay", 11, 0.4).slab((2, 4), fill="Z").landing()
    b.hline(0, 20, 22, ".")
    b.hline(2, 1, 4, "#").hline(2, 5, 6)
    b.hline(7, 1, 3).put(2, 6, "K")
    b.hline(8, 6, 8, "B").hline(6, 9, 11, "B").hline(4, 7, 9, "B")
    b.hline(8, 20, 22, "O").hline(6, 16, 21, "O").hline(4, 22, 24, "O").hline(2, 19, 22, "O")
    b.spawn = [(7, 9), (19, 9)]
    b.recipe = [
        {"blue": ("go", [(7, 7), (3, 6)]), "orange": ("go", [(21, 7), (17, 5)])},
        {"blue": ("grab",), "orange": ("hold",)},
        {"blue": ("throw",), "orange": ("catch",)},
        {"blue": ("go", [(7, 7), (10, 5), (8, 3), (5, 1), (3, 1)]), "orange": ("hold",)},
        {"blue": ("catch",), "orange": ("throw",)},
        {"blue": ("go", [(5, -1)]), "orange": ("go", [(23, 3), (21, 1), (23, -1)])},
    ]
    return b


def island_toss() -> CB:
    b = CB("island_toss", 10, 0.5).slab().landing()
    b.hline(7, 2, 8).put(2, 6, "D").put(2, -1, "t")
    b.hline(3, 15, 20, "O").put(17, 3, "-").put(17, 2, "K")
    b.spawn = [(10, 8), (13, 8)]
    b.recipe = [
        {"orange": ("go", [(5, 6), (8, 6)]), "blue": ("hold",)},
        {"orange": ("hold",), "blue": ("go", [(4, 6), (7, 6)])},
        {"orange": ("fly", (17, 2)), "blue": ("launch", 1)},
        {"orange": ("grab",), "blue": ("go", [(6, 6)])},
        {"orange": ("throw",), "blue": ("catch",)},
        {"orange": ("go", [(12, 8), (6, 6)]), "blue": ("enter", (2, 6))},
        {"orange": ("enter", (2, 6)), "blue": ("hold",)},
    ]
    return b


def box_button_short() -> CB:
    b = CB("box_button", 9, 0.05).slab((11, 13), fill="R").landing()
    b.put(8, 7, "X").put(17, 7, "G").put(3, 7, "g").put(24, 7, "r")
    b.hline(6, 3, 6).hline(4, 7, 10).hline(2, 9, 15)
    b.spawn = [(4, 7), (6, 7)]
    b.recipe = [
        {"A": ("go", [(3, 7)]), "B": ("go", [(6, 7)])},
        {"A": ("hold",), "B": ("push", (24, 7), 1)},
        {"A": ("hold",), "B": ("go", [(14, 7)])},
        {"A": ("go", [(5, 5), (8, 3), (10, 1), (10, -1)]), "B": ("go", [(4, 5), (9, 3), (14, 1), (14, -1)])},
    ]
    return b


ROOMS = [mail_slot, stool, trust_bridge, window, relay, island_toss, box_button_short]

for _n in ("key_door_intro", "box_button", "boost_ledge", "hold_door", "key_relay", "elevator", "launch", "box_weight", "lanes", "launch_catch"):
    globals()["old_" + _n] = getattr(chunks, _n)


def swapped(cb: CB) -> CB:
    """Same room with the colours exchanged, so the other player gets each role."""
    tr = str.maketrans("BO", "OB")
    cb.g = [list("".join(r).translate(tr)) for r in cb.g]
    other = {"blue": "orange", "orange": "blue"}
    cb.recipe = [{other.get(role, role): a for role, a in ph.items()} for ph in cb.recipe]
    return cb


def relay_sw(): return swapped(relay())
def mail_slot_sw(): return swapped(mail_slot())
def island_toss_sw(): return swapped(island_toss())
def stool_sw(): return swapped(stool())
def trust_bridge_sw(): return swapped(trust_bridge())
