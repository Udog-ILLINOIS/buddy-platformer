from aim import *
cols = list(range(1, 25))
for cc in (1, 2, 3, 3.3):
    scan(relay, 0, 9, cols, (cc, 1), "floor->Lshelf (want none)")
    scan(relay, 1, 5, list(range(16, 22)), (cc, 1), "Oledge->Lshelf (want Y)")
    scan(relay, 1, 3, list(range(17, 20)), (cc, 1), "Orung3->Lshelf")
for cc in (21.7, 22, 23, 24):
    scan(relay, 0, 9, cols, (cc, 1), "floor->Rperch (want none)")
    scan(relay, 0, 6, [1,2,3], (cc, 1), "pedestal->Rperch (want none)")
    scan(relay, 0, 5, [9,10,11], (cc, 1), "Brung5->Rperch")
    scan(relay, 0, 3, [5,6,7], (cc, 1), "Brung3->Rperch")
scan(relay, 0, 6, [1,2,3], (17, 5), "pedestal->Oledge (want Y)")
scan(relay, 0, 9, cols, (17, 5), "floor->Oledge")
scan(relay, 0, 6, [1,2,3], (18, 3), "pedestal->Orung3")
scan(relay, 0, 9, cols, (18, 3), "floor->Orung3")
