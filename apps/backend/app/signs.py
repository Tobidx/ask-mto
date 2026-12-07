"""Curated Ontario road-sign bank for picture quiz questions.

The real G1 knowledge test shows the sign and asks what it means, but
the handbook's sign images never survived the PDF/OCR pipeline, so the
quiz generator could only ask about signs in words. This bank pairs
each common sign with a stable key the frontend draws as an SVG tile,
its correct meaning, and a short handbook-style explanation. Meanings
double as the distractor pool: every question's wrong options are
other signs' meanings, so options stay plausible.
"""

import random

# key: stable id the frontend maps to an SVG drawing.
# name: sign name (used in the explanation).
# meaning: the correct answer text.
# fact: one-sentence explanation shown after answering.
SIGNS = [
    {"key": "stop", "name": "Stop sign",
     "meaning": "Come to a complete stop and proceed only when it is safe",
     "fact": "A stop sign means you must come to a complete stop, yield the right of way, and proceed only when it is safe."},
    {"key": "yield", "name": "Yield sign",
     "meaning": "Slow down, yield the right of way, and stop if necessary",
     "fact": "A yield sign means slow down, let other traffic and pedestrians go first, and stop if you need to."},
    {"key": "do_not_enter", "name": "Do not enter sign",
     "meaning": "Do not enter this road",
     "fact": "The do not enter sign marks roads and entrances where traffic is not allowed to enter."},
    {"key": "speed_limit_50", "name": "Maximum speed sign",
     "meaning": "The maximum speed limit is 50 km/h",
     "fact": "This sign sets the maximum legal speed. Where no limit is posted in a city or town, the limit is 50 km/h."},
    {"key": "no_parking", "name": "No parking sign",
     "meaning": "Parking is not permitted here",
     "fact": "A no parking sign means you may stop briefly to load or unload and let passengers in or out, but you may not park."},
    {"key": "parking", "name": "Parking sign",
     "meaning": "Parking is permitted here",
     "fact": "A green P sign marks a place where parking is permitted, sometimes with time limits shown on the sign."},
    {"key": "one_way", "name": "One way sign",
     "meaning": "Traffic flows only in the direction of the arrow",
     "fact": "A one way sign means all traffic on the road must travel in the direction of the arrow."},
    {"key": "keep_right", "name": "Keep right sign",
     "meaning": "Keep to the right of the traffic island or obstruction",
     "fact": "This sign is placed at traffic islands and obstructions: pass on the right side only."},
    {"key": "two_way_traffic", "name": "Two-way traffic sign",
     "meaning": "Two-way traffic ahead",
     "fact": "This warning sign means the road ahead carries traffic in both directions."},
    {"key": "curve_ahead", "name": "Curve ahead sign",
     "meaning": "The road curves ahead in the direction shown",
     "fact": "A curve sign warns that the road bends ahead. Slow down before the curve."},
    {"key": "sharp_turn", "name": "Sharp turn sign",
     "meaning": "A sharp turn is ahead",
     "fact": "A sharp turn sign warns of a sudden, tight change in the road's direction. Reduce speed."},
    {"key": "winding_road", "name": "Winding road sign",
     "meaning": "The road winds with a series of curves ahead",
     "fact": "A winding road sign warns of several curves ahead. Keep your speed down and stay in your lane."},
    {"key": "merge", "name": "Merge sign",
     "meaning": "Traffic merges ahead",
     "fact": "A merge sign warns that traffic from another road joins ahead. Be ready to adjust your speed and position."},
    {"key": "traffic_signal_ahead", "name": "Traffic signal ahead sign",
     "meaning": "Traffic signals are ahead; be prepared to stop",
     "fact": "This sign warns that a traffic light is ahead, sometimes hidden by a curve or hill. Be prepared to stop."},
    {"key": "stop_sign_ahead", "name": "Stop sign ahead sign",
     "meaning": "A stop sign is ahead",
     "fact": "This sign warns that a stop sign is ahead, so you can slow down in time to stop."},
    {"key": "pedestrian_crossing", "name": "Pedestrian crossing sign",
     "meaning": "Pedestrians cross here; watch for people crossing",
     "fact": "This sign warns of a pedestrian crossing ahead. Slow down and yield to people crossing."},
    {"key": "school_crossing", "name": "School crossing sign",
     "meaning": "School crossing ahead; children may be crossing",
     "fact": "The pentagon-shaped school crossing sign warns that children cross here. Slow down and watch for the crossing guard."},
    {"key": "deer_crossing", "name": "Deer crossing sign",
     "meaning": "Deer cross in this area; be alert for animals on the road",
     "fact": "This sign marks an area where deer often cross. Scan the shoulders, especially at dawn and dusk."},
    {"key": "slippery_when_wet", "name": "Slippery when wet sign",
     "meaning": "The road may be slippery when wet",
     "fact": "This sign warns that the pavement gets slippery in rain. Slow down and avoid sudden moves when it is wet."},
    {"key": "hill_ahead", "name": "Steep hill sign",
     "meaning": "A steep hill is ahead",
     "fact": "A steep hill sign warns of a sharp downgrade ahead. Slow down and use a lower gear on long hills."},
    {"key": "lane_ends", "name": "Lane ends sign",
     "meaning": "The lane ends ahead",
     "fact": "This sign warns that your lane ends ahead. Merge safely into the next lane."},
    {"key": "railway_crossing", "name": "Railway crossing sign",
     "meaning": "A railway crossing is ahead",
     "fact": "The crossbuck marks a railway crossing. Slow down, look both ways, and stop if a train is coming."},
    {"key": "bicycle_crossing", "name": "Bicycle crossing sign",
     "meaning": "Bicycles cross here; watch for cyclists",
     "fact": "This sign warns that cyclists cross the road here. Slow down and check for bicycles before proceeding."},
    {"key": "school_zone", "name": "School zone sign",
     "meaning": "You are entering a school zone; slow down and watch for children",
     "fact": "A school zone sign marks the area near a school. Slow down and be alert for children."},
]

SIGN_TOPIC = "Traffic signals and signs"


def build_sign_questions(count, rng=None):
    """Build up to `count` picture questions, each with a different sign."""
    rng = rng or random
    picks = rng.sample(SIGNS, min(count, len(SIGNS)))
    meanings = [s["meaning"] for s in SIGNS]
    items = []
    for sign in picks:
        distractors = rng.sample(
            [m for m in meanings if m != sign["meaning"]], 3)
        options = distractors + [sign["meaning"]]
        rng.shuffle(options)
        items.append({
            "question": "What does this sign mean?",
            "options": options,
            "correct_index": options.index(sign["meaning"]),
            "explanation": sign["fact"],
            "source": "",
            "topic": SIGN_TOPIC,
            "sign": sign["key"],
        })
    return items
