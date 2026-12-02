"""
Command-line crowd forecast for one station.

    python predict_and_recommend.py "Guindy" Wednesday 09:30
    python predict_and_recommend.py "Vadapalani" Sunday            # whole-day curve
"""
import sys

import crowd_model as cm


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 1
    sid = cm.resolve_station(argv[1])
    if not sid:
        print(f"Unknown station: {argv[1]}")
        return 1
    day_name = argv[2].capitalize()
    if day_name not in cm.DAYS:
        print(f"Unknown day: {argv[2]}")
        return 1
    day = cm.DAYS.index(day_name)
    model, metrics = cm.load()
    if model is None:
        print("No trained model. Run: python train_crowd_model.py")
        return 1

    if len(argv) >= 4:
        h, m = (int(x) for x in argv[3].split(":"))
        times = [h + m / 60]
    else:
        times = cm.SNAPSHOT_SLOTS

    probs = cm.predict_proba(model, [sid] * len(times), times, [day] * len(times))
    print(f"{cm.STATIONS[sid]['name']} - {day_name}")
    for t, p in zip(times, probs):
        level = cm.CLASSES[int(p.argmax())]
        load = cm.expected_load(p, metrics)
        bar = "#" * int(load / 4)
        print(f"  {int(t):02d}:{int(round(t % 1 * 60)):02d}  {level:<9} {load:5.1f}%  {bar}"
              f"   (Low {p[0]:.0%} / Moderate {p[1]:.0%} / High {p[2]:.0%})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
