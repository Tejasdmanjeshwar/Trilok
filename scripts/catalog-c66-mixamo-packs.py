#!/usr/bin/env python3
"""Builds assets/animations/sources/mixamo-packs-v1.json from the owner's
Mixamo pack zips (not committed): clip ids, labels, product ids, categories,
playback, source hashes and durations. Exact duplicates (same FBX bytes) are
kept once. Run: python3 -I scripts/catalog-c66-mixamo-packs.py <zip>...
"""
import hashlib, json, re, struct, sys, zipfile
from collections import defaultdict

PACKS = {
  "Great_Sword_Pack.zip": ("greatsword", "Greatsword", [
     ("draw a great sword ", "draw "), ("two handed sword ", ""), ("great sword ", "")]),
  "Pro_Sword_and_Shield_Pack.zip": ("sword-shield", "Sword & shield", [
     ("sword and shield ", ""), ("draw sword ", "draw "), ("sheath sword ", "sheathe ")]),
  "Pro_Melee_Axe_Pack.zip": ("axe", "Axe", [
     ("standing melee attack ", ""), ("standing melee ", ""), ("unarmed equip ", "equip "),
     ("standing disarm ", "disarm "), ("standing ", "")]),
  # Single Mixamo dodges zipped by hand (Lab, C6.6 phase A). Hips path:
  # "Dodging" ducks low and sways back to the right; "Dodging_Right" sways
  # the torso right in place; "Dodging_Back" hops back about 2.3 m.
  "Dodge_Pack.zip": ("dodge", "Dodge", [
     ("dodging_right", "right"), ("dodging_back", "back"), ("dodging", "duck")]),
  "Locomotion_Pack_1.zip": ("locomotion", "Locomotion", [
     ("left turn 90", "left quarter turn"), ("right turn 90", "right quarter turn")]),
  # C6.6 6c-8 (owner, 14 Dec): only the clips the plan uses (an optional
  # fourth entry lists the kept names, after the prefix is stripped).
  # Longbow: the archer's dodges, dive, close-range kick and punch, aiming
  # on the move, recoil (6c), the bow block (7) and the headshot reaction (8).
  # Then (owner, 15 Dec) every clip that varies how a character stands,
  # moves, turns, reacts and dies, so fighters need not share one idle, run
  # or death: the rest of Longbow, and Action Adventure but its cover and
  # sneaking (stealth, not variety).
  "Pro_Longbow_Pack.zip": ("longbow", "Longbow", [("standing ", "")]),
  "Action_Adventure_Pack.zip": ("adventure", "Adventure", [], {
     "falling to roll", "hard landing", "run to stop", "idle", "running", "walking",
     "left turn", "right turn", "jumping up", "falling idle"}),
  # Male Injured: wounds shown on the body (8), every clip.
  "Male_Injured_Pack.zip": ("injured", "Injured", [("injured ", "")]),
  # Hit reactions, falls and deaths (owner, 15 Dec; physics stages 1-2), with
  # the attacking clips it holds: stabs (a thrust candidate) and a headbutt
  # (a bind breaker, 7b). Strangling and the wrestling throw are left out.
  # Mostly a boxing set: the hands start at the chin, so on an armed body
  # these drive the legs and torso and the arms keep the weapon's guard.
  "Mixamo_Hit.zip": ("hit", "Hit", [], {
     "big hit to head", "big kidney hit", "big rib hit", "big stomach hit", "head hit", "hit to body",
     "rib hit", "kidney hit", "stomach hit", "receiving an uppercut", "stumble backwards",
     "shoulder hit and fall", "sweep fall", "hit to the legs", "fall flat", "livershot knockdown",
     "dying", "stabbing", "illegal headbutt", "kick to the groin"}),
  # Owner (16 Dec): single Mixamo clips zipped by hand. Multi-blow combos:
  # one-hand club (mace, hand axe), two-hand club (gada, battle axe, war
  # hammer), two-hand sword (greatsword) and dual weapon (the rare dual
  # wield, light weapons only). Deaths chosen by where and how hard the
  # killing blow lands (the crouching headshot only from a kneel).
  "Combo_Pack.zip": ("combo", "Combo", []),
  # Owner (19 Dec): knockdowns, the ground and getting back up (falls from a
  # hit, lying hurt, the get-ups), with a few standing turns and crouches.
  "Mixamo_Getup_Knockdown.zip": ("getup", "Knockdown & get-up", []),
  # Owner (20 Dec): Explosive's RPG Character pack (free, Unity Asset Store,
  # claimed on the owner's account): unarmed locomotion with 8-way strafes,
  # turns in place, rolls, dodges, directional hits, attacks. Another rig
  # (PACK_SOURCE), retargeted by the same baker.
  "RPG_Character_Animation_Pack_FREE.zip": ("rpg", "RPG Character", [("rpg-character@unarmed-", "")]),
  # Owner (19 Dec): the same pack's two-handed sword set (the later release),
  # for every two-handed weapon (greatsword, gada, battle axe, war hammer).
  "RPG_Character_2Hand_Sword.zip": ("rpg2h", "RPG Two-Hand", [("rpg-character@2hand-sword-", "")]),
  "Death_Pack.zip": ("death", "Death", []),
}
# Categories decided per clip where the name misleads (Hit pack: "kick to the
# groin" is the one kicked, a reaction; the stabs and headbutt attack).
CATEGORY_OF = {("hit", "stabbing"): "attack", ("hit", "illegal headbutt"): "attack",
               ("hit", "dying"): "react",
               # Knockdown & get-up: falls from a blow, lying hurt and getting
               # back on the feet are reactions (as the UAL get-up is).
               **{("getup", n): "react" for n in ("knocked out", "fallen idle", "stumble backwards",
                   "shoulder hit and fall", "fall over", "fall flat", "receiving a big uppercut")},
               **{("getup", n): "react" for n in ("getting up", "standing up", "stand",
                   "crouch to stand", "lifting")},
               **{("getup", n): "idle" for n in ("look over shoulder", "standing")}}
RPG_REACT = ("gethit-b1", "gethit-f1", "gethit-f2", "gethit-l1", "gethit-r1", "revive1", "stunned",
             "death1", "knockback-back1", "knockback-back2", "knockdown1", "getup1")
for _slug in ("rpg", "rpg2h"):
    CATEGORY_OF.update({(_slug, n): "react" for n in RPG_REACT})
    CATEGORY_OF.update({(_slug, n): "move" for n in ("land", "fall")})
    CATEGORY_OF.update({(_slug, n): "melee" for n in ("sheath-back-unarmed", "unsheath-back-unarmed")})
CATEGORY_OF.update({("rpg", n): "dodge" for n in (
    "roll-forward", "roll-backward", "roll-left", "roll-right", "roll-forward-loop")})
# Clips that loop though their names say otherwise.
LOOPS = {("rpg", "turn-left-loop"), ("rpg", "turn-right-loop"), ("rpg", "roll-forward-loop")}
# Packs from another source than the catalogue's (Mixamo): their creator,
# licence and rig, and the model whose bind pose their clips are posed from.
PACK_SOURCE = {slug: {"creator": "explosive", "license": "Unity Asset Store EULA",
                      "origin": "https://assetstore.unity.com", "rig": "explosive",
                      "bindPoseFile": "rpg-character.fbx"} for slug in ("rpg", "rpg2h")}
# Whole packs of one category (their names carry none).
PACK_CATEGORY = {"combo": "attack", "death": "react"}

def fbx_seconds(b):
    ver = struct.unpack_from('<I', b, 23)[0]; big = ver >= 7500; stop = [None]
    def node(o):
        if big: end, np_, pl = struct.unpack_from('<QQQ', b, o); o += 24
        else: end, np_, pl = struct.unpack_from('<III', b, o); o += 12
        nl = b[o]; name = b[o+1:o+1+nl]; o += 1+nl
        if end == 0: return None
        props = []; p = o
        for _ in range(np_):
            t = chr(b[p]); p += 1
            if t in 'SR':
                l = struct.unpack_from('<I', b, p)[0]; props.append(b[p+4:p+4+l]); p += 4+l
            elif t == 'L': props.append(struct.unpack_from('<q', b, p)[0]); p += 8
            elif t in 'ID': p += 8 if t == 'D' else 4; props.append(None)
            elif t == 'F': p += 4; props.append(None)
            elif t == 'Y': p += 2; props.append(None)
            elif t in 'CB': p += 1; props.append(None)
            elif t in 'fdlib':
                n, enc, cl = struct.unpack_from('<III', b, p); p += 12+cl; props.append(None)
            else: raise ValueError(t)
        if name == b'P' and props and props[0] == b'LocalStop':
            v = [x for x in props if isinstance(x, int)]
            if v: stop[0] = max(stop[0] or 0, v[-1])
        o = o+pl
        while o < end-(25 if big else 13):
            r = node(o)
            if r is None: break
            o = r
        return end
    o = 27
    while o < len(b)-200:
        r = node(o)
        if r is None: break
        o = r
    return round(stop[0]/46186158000, 4) if stop[0] else None

def category(name):
    n = name
    if re.search(r"^dodg|^dive|^(duck|right|back)$", n): return "dodge"
    if re.search(r'^fall', n): return "move"
    if re.search(r'\bbow\b|^draw arrow|^aim (overdraw|recoil)', n): return "bow"
    if re.search(r'death|dying', n): return "react"
    if re.search(r'impact|react', n): return "react"
    if 'block' in n: return "defend"
    if re.search(r'casting|power up|spell', n): return "spell"
    if re.search(r'^(draw|sheathe|equip|disarm)', n): return "melee"
    if re.search(r'taunt|roar|flexing', n): return "idle"
    if re.search(r'attack|slash|kick|punch|combo|spin|backhand|downward|horizontal|360|taunt|battlecry|thump', n): return "attack"
    if re.search(r'\bturn\b', n): return "turn"
    if re.search(r'walk|run|strafe|jump|crouch|roll|landing', n): return "move"
    if 'idle' in n: return "idle"
    raise ValueError("No category for " + name)

def loops(name):
    if re.search(r'to standing|jump|attack|turn|stop|recoil|land', name): return False
    return bool(re.search(r'idle|walk|run|strafe|crouching|\bloop\b', name))

# Draw and sheathe clips (C6.6 batch 4): when the weapon changes holder (the
# hand takes it from the body, or leaves it there), as a fraction of the clip,
# and which body bone carries the holder. Measured from the retargeted hands:
# the moment the hand rests at the holder (draw 1 ends there and draw 2
# starts there; sheathe 1 ends there and sheathe 2 starts there).
HOLDERS = {
    "greatsword-draw-1": ("chest", "take", 1.0), "greatsword-draw-2": ("chest", "take", 0.0),
    "sword-shield-draw-1": ("pelvis", "take", 1.0), "sword-shield-draw-2": ("pelvis", "take", 0.0),
    "sword-shield-sheathe-1": ("pelvis", "put", 0.79), "sword-shield-sheathe-2": ("pelvis", "put", 0.0),
    "axe-equip-over-shoulder": ("chest", "take", 0.539), "axe-disarm-over-shoulder": ("chest", "put", 0.54),
    "axe-equip-underarm": ("pelvis", "take", 0.545), "axe-disarm-underarm": ("pelvis", "put", 0.374),
}

# Bow clips drawn from their first frame (C6.6, owner 15 Dec: prop clips go
# through the prop's own pipeline). The baker measures their markers from the
# source hands (nocked from the start; "release" where the draw hand snaps
# off the string) and fails unless every drawn frame, on the target body,
# keeps the bow's draw limits (apps/web/src/studio/BowDrawLimits.ts).
ARCHERY_DRAWN = {"longbow-aim-overdraw", "longbow-aim-recoil", "longbow-aim-walk-back",
                 "longbow-aim-walk-forward", "longbow-aim-walk-left", "longbow-aim-walk-right"}
# Clips that repeat one already baked through its own pipeline: not baked
# again. Longbow "standing draw arrow" is the archery source clip
# (archer-draw-arrow-from-quiver, scripts/bake-c65-archery-source.mjs):
# same length, every joint within 1.5 deg at every key.
DUPLICATE_OF = {"longbow-draw-arrow": "archer-draw-arrow-from-quiver"}

def main(paths):
    seen = {}; packs = []
    for path in paths:
        zipname = path.rsplit('/', 1)[-1].split('-', 1)[-1] if '-' in path.rsplit('/', 1)[-1][:9] else path.rsplit('/', 1)[-1]
        if zipname not in PACKS: raise SystemExit("Unknown pack " + zipname)
        slug, label, strips, *keep = PACKS[zipname]
        keep = keep[0] if keep else None
        raw = open(path, 'rb').read()
        zf = zipfile.ZipFile(path)
        rows = []
        for info in sorted(zf.infolist(), key=lambda i: i.filename.lower()):
            fname = info.filename.rsplit('/', 1)[-1]
            if not fname.lower().endswith('.fbx') or fname.lower() == 'x bot.fbx': continue
            if slug in PACK_SOURCE and fname.lower() == PACK_SOURCE[slug]["bindPoseFile"]: continue
            data = zf.read(info); h = hashlib.sha256(data).hexdigest()
            if h in seen: print("duplicate", fname, "=", seen[h], file=sys.stderr); continue
            seen[h] = slug + "/" + fname
            base = fname[:-4].lower().strip()
            m = re.match(r'^(.*?)\s*\((\d+)\)$', base)
            number = int(m.group(2)) if m else None
            base = m.group(1) if m else base
            for a, b in strips:
                if base.startswith(a): base = b + base[len(a):]; break
            base = re.sub(r'\bver\.\s*', '', base).strip()
            if keep is not None and base not in keep: continue
            mm = re.match(r'^(.*?)\s+(\d+)$', base)
            if mm and number is None: base, number = mm.group(1), int(mm.group(2))
            rows.append(dict(file=info.filename, sha=h, bytes=len(data), base=base, number=number,
                             seconds=fbx_seconds(data)))
        groups = defaultdict(list)
        for r in rows: groups[r['base']].append(r)
        # Mixamo saves a second download of "X" as "X (1)": with a plain "X"
        # beside it, "X" is take 1 and "X (n)" take n+1 (no id collides).
        for g in groups.values():
            if any(r['number'] is None for r in g):
                for r in g:
                    if r['number'] is not None: r['number'] += 1
        clips = []
        for r in rows:
            n = r['number'] if r['number'] is not None else (1 if len(groups[r['base']]) > 1 else None)
            words = r['base'] + (" " + str(n) if n else "")
            s = re.sub(r'[^a-z0-9]+', '-', words).strip('-')
            cat = CATEGORY_OF.get((slug, r['base'])) or PACK_CATEGORY.get(slug) or (category(r['base']) if slug != "hit" else "react")
            clips.append({"id": slug + "-" + s, "productId": cat + "." + slug + "." + s,
                          "label": label + " · " + words, "category": cat,
                          "behavior": "loop" if ((loops(r['base']) or (slug, r['base']) in LOOPS) and slug not in PACK_CATEGORY) else "one_shot",
                          "sourceFile": r['file'], "sourceSha256": r['sha'], "sourceBytes": r['bytes'],
                          "durationSeconds": r['seconds']})
        clips = [c for c in clips if c['id'] not in DUPLICATE_OF]
        for c in clips:
            if c['id'] in ARCHERY_DRAWN: c['archery'] = "drawn"
        for c in clips:
            if c['id'] in HOLDERS:
                bone, direction, at = HOLDERS[c['id']]
                c['holder'] = {"bone": bone, "direction": direction, "swapAt": at}
        ids = [c['id'] for c in clips]
        if len(set(ids)) != len(ids): raise SystemExit("Duplicate ids in " + slug)
        pack = {"id": slug, "label": label, "archive": zipname,
                "archiveSha256": hashlib.sha256(raw).hexdigest(), "archiveBytes": len(raw)}
        # Both fists on one handle: the baker measures the source grip here.
        if slug in ("greatsword", "rpg2h"): pack["twoHandedGrip"] = True
        if slug in PACK_SOURCE:
            src = PACK_SOURCE[slug]
            pack.update({k: src[k] for k in ("creator", "license", "origin", "rig")})
            model = [i for i in zf.infolist() if i.filename.rsplit('/', 1)[-1].lower() == src["bindPoseFile"]]
            if len(model) != 1: raise SystemExit("No bind pose model in " + zipname)
            data = zf.read(model[0])
            pack["bindPose"] = {"sourceFile": model[0].filename, "sourceSha256": hashlib.sha256(data).hexdigest()}
        pack["clips"] = clips
        packs.append(pack)
    out = {"schemaVersion": 1, "kind": "licensed-source-reference", "exposedToBrowser": False,
           "creator": "mixamo", "license": "Mixamo terms of use", "origin": "https://www.mixamo.com",
           "take": "mixamo.com", "sourceCommitted": False,
           "sourcePolicy": "The pack zips are not kept in the repository; only the baked clips are. To rebake, put the owner's zips in a folder and run scripts/bake-c66-mixamo-packs.mjs --sources <folder>; every hash must match.",
           "packs": packs}
    print(json.dumps(out, indent=2, ensure_ascii=False))

main(sys.argv[1:])
