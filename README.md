# Chennai Metro: Crowd-Aware Journey Planner

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![scikit-learn](https://img.shields.io/badge/scikit--learn-1.9-F7931E?logo=scikit-learn&logoColor=white)](https://scikit-learn.org/)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

## 1. Overview

A commuter app for Chennai Metro Rail (CMRL) that answers one question:

> **"Which train should I take?"**

For any start station, destination, day and time it lists the next trains on the real timetable, with:

- departure and arrival times, total duration and changes
- the official fare (token and Singara Chennai card / QR, 20% off)
- predicted crowding and the chance of boarding the first train that comes
- which coach to stand at

It covers all three operating lines and **51 stations**:

- **Blue Line**: Wimco Nagar Depot ↔ Airport
- **Green Line**: Puratchi Thalaivar Dr. M.G.R. Central ↔ St. Thomas Mount
- **Yellow Line** (Corridor 4, opened 11 October 2026): Poonamallee Bypass ↔ Vadapalani, 07:00–21:00. The six stations between Porur Junction and Vadapalani are not open yet, so trains run non-stop over that stretch. Change at Vadapalani for the Green Line; Blue Line trips change twice (Vadapalani, then Alandur or Central).

The app is available in **English and Tamil**.

## 2. What is real and what is estimated

| Shown in the app | Source |
|---|---|
| Stations, line order, interchanges (Central, Alandur, Vadapalani) | CMRL network and station pages |
| Fares | Official CMRL fare chart, parsed from `data/raw/Fare-chart-for-all-stns.pdf`; Yellow Line fares from CMRL's October 2026 table `data/raw/phase2/Fare-Table.pdf`, which is an image, read with tesseract into `data/raw/phase2/fare_table_ocr.csv`. The build refuses the OCR unless all 1,640 Phase I fares in it match the text chart exactly |
| First/last trains and headways (including the weekday-peak Washermanpet–Alandur short loop, the Central–Airport inter-corridor service and the Yellow Line) | Official CMRL timetable PDFs in `data/raw/` and `data/raw/phase2/` (w.e.f. 24.11.2026) |
| Run times between stations | **Estimated**: line averages; the Yellow Line is set so Poonamallee Bypass–Vadapalani takes about 31 min, the press-reported figure (CMRL publishes no station-to-station times). Change times at interchanges are estimates too (Vadapalani 8 min) |
| Feeder minibus routes (S51–S100), their stops and tentative departure times; bus terminals, suburban rail and the airport next to stations | CMRL's Metro Connect page and route timetable PDFs, and its Multimodal Integration page, parsed by `build_bus_connections.py` (needs `pdftotext`). A route whose PDF starts somewhere else (S56) is listed without times |
| Entry/exit gates and what each leads to, platform numbers and directions, lifts and escalators | Official CMRL station pages (chennaimetrorail.org/station-information), parsed by `build_station_layouts.py` |
| Peak hours | Derived from the time of day (weekday 08:00–11:00 and 17:00–20:00); never sent by the client |
| **Platform crowd level** (Low / Moderate / High) | **ML model trained on synthetic data** (see §4) |
| Train load, coach loads, free seats, boarding chance | Documented heuristic on top of the ML forecast (see §5) |

CMRL does not publish per-station, per-30-minute ridership. Because of that, the crowd model is trained on a **synthetic** dataset with commuter-like patterns, and the app says so wherever crowd numbers appear. No GPS, live train positions or live passenger counts are used.

## 3. Features

The app has three tabs: **Plan**, **Map** and **Crowd trends**. It is designed phone-first.

- **Plan** (answer first):
  - a compact From / To / time bar, then the train to take on the first screen: when it leaves, when it arrives, fare, changes, predicted crowd, best coach, and why it was chosen
  - the recommendation rule: the train that arrives first, unless one at least 15 points emptier arrives no more than 8 minutes later
  - the other trains as compact rows tagged *Fastest*, *Least crowded* or *Fewest changes*
  - **time to reach the platform** (on the platform, 2, 5, 10, 15 or 20 min; default 5): when leaving now, trains you can't reach in time are skipped, and the card says when to set off
- **Buses & connections**: the station guide lists the Metro Connect feeder minibuses that start there (next departures, all stops, timetable link), nearby bus terminals and rail stations with walking distance, and which gate has a bus stop. When your destination has feeder buses, the trip steps show the next ones after you arrive. Times are CMRL's tentative timetables.
- **Station guide** (tap "Platform N" on the answer, "Which exit?" in the steps, or "Gates & platforms" on the Map):
  - street level: every entry/exit gate, step-free access, and a search for the gate nearest a place ("hospital", "bus stop")
  - concourse: tickets and fare gates, lifts and escalators
  - platforms: numbered, by line and direction, with your train's platform highlighted
  - **station map**: a schematic of the levels you pass through (street gates, intermediate level where CMRL lists one, unpaid/paid concourse with fare gates, platforms) with the number of lifts and escalators between each pair of levels, animated in your direction of travel, plus a link to the street map. It is labelled *schematic, not to scale*: CMRL publishes no floor plans, so gate positions are not drawn
- **Motion**: cards fade in as they scroll into view, the header shows a scroll-progress bar, results enter in a short stagger, the planned route draws itself on the map, and lazily loaded sheets show a skeleton. Only opacity and transform animate, and everything is switched off under *reduce motion*
- **Train details** (tap any train):
  - step-by-step directions
  - estimated load per coach (coach 1 is women only)
  - quick answers ("Will I get a seat?", "Should I wait?")
  - "How is this estimated?" with every factor, plus a what-if slider
  - optional Gemini answers to free-text questions, grounded in the trip plan (requires `GEMINI_API_KEY`)
- **Map**:
  - schematic map of both lines with the planned route highlighted
  - stops, fare and journey time identical to Plan
  - a crowding overlay
  - departures for any station
  - crowding along each line
- **Crowd trends**:
  - the day curve for any station, usable by tap or arrow keys
  - busiest and quietest windows
  - a week heatmap
  - "plan at this time"
- **Trip reports**: after a trip, commuters can report how crowded it was. Reports are used the next time the model is retrained.
- **Validation**:
  - same origin and destination is rejected
  - unknown stations are rejected
  - outside service hours (05:00–23:00) the app shows a "closed" state
  - only trains heading towards the destination are offered
- **Works without the Python service**: the model's predictions for every station × day × 30-minute slot are bundled with the app, about 7 KB gzipped (`web/src/data/crowdSnapshot.json`). They are re-downloaded only when the server's model is newer.
- **Languages**: English and Tamil, including recommendation reasons, quick answers and the estimate details. Station names stay in English.

### Performance and accessibility (production build, Lighthouse mobile)

| | Before redesign | Now |
|---|---|---|
| Performance / Accessibility / Best practices / SEO | 65 / 95 / 100 / 91 | **99 / 100 / 100 / 100** |
| Largest contentful paint (simulated slow 4G) | 5.5 s | 2.0 s |
| Data transferred | 765 KB | 155 KB |
| Train answer on a throttled mid-range phone | 4.7 s, below the fold | 1.3 s, on the first screen |

Other measures:

- every control has a touch target of at least 44 px
- all text is at least 12 px
- crowd levels are always given in words as well as colour
- charts work with a keyboard
- the system font shows until the one web font loads

## 4. Crowd model

- **Data**: `generate_training_data.py` produces 8 weeks × 51 stations × 36 half-hour slots = **102,816 rows**:
  - Each station has a type (residential, business district, hub, leisure) and a size.
  - Load follows morning and evening rush curves that depend on station type and day of week, plus noise.
  - The label is `Crowd_Level`: Low (<40%), Moderate (40–70%) or High (>70%).
- **Features** (`crowd_model.py`): station, station type, station size, time of day (decimal, sin, cos), day of week, weekend flag.
- **Model**: `CalibratedClassifierCV(RandomForestClassifier(n_estimators=60, max_depth=12), method="sigmoid", cv=3)` with balanced class weights.
- **Validation**: a time-aware split. The model trains on the earlier dates (2026-08-03 → 09-15) and is tested on the final 20% of dates (09-16 → 09-27). Commuter reports are added to the training side only.

| Method (held-out test days) | Accuracy | Macro F1 |
|---|---|---|
| **Random Forest (calibrated)** | **93.2%** | **0.857** |
| Peak-hour rule (High in peak, else Low) | 84.5% | 0.667 |
| Always predict the most common class | 79.4% | 0.295 |

Log loss: 0.203. The numbers are recomputed on every training run and shown in the app's **Model** dialog.

These scores measure how well the model recovers the patterns of the synthetic generator. They say nothing about accuracy on real CMRL crowds; that would need real counts or a large set of commuter reports.

## 5. From platform forecast to train load

`web/src/utils/network.ts` (`estimateTrainLoad`) starts from the ML platform load and multiplies it by three factors:

- **Rush direction**:
  - ×1.15 towards the city core in the morning rush and away from it in the evening rush
  - ×0.8 in the opposite direction
- **Position on the run**: ×(0.55 + 0.45·min(1, stops already made / 6)), because trains that started nearby are emptier.
- **Frequency**: ×√(headway / 7), clamped to 0.75–1.35. The 3-minute short loop spreads the crowd.

Then:

- **Coaches**: ×[0.85, 1.1, 1.1, 0.8] (middle coaches fill first). Coach 1 is reserved for women, so coach advice picks from coaches 2–4.
- **Free seats**: 40 seats per coach, scaled down as load rises above 0%, reaching zero at 45%.
- **Boarding chance**: `99 / (1 + e^((load − 100)/6))`, clamped to 30–99%.

Every factor that applies is listed under "How is this estimated?" in the app.

## 6. Architecture

```
data/raw/*.pdf ──► build_network_data.py ──► web/src/data/network.json  (stations, fares, timetable rules)
generate_training_data.py ──► data/processed/training_crowd_data.csv
train_crowd_model.py (crowd_model.py) ──► models/crowd_predictor.pkl
                                      └──► web/src/data/crowdSnapshot.json (bundled predictions)

ml_service.py (FastAPI :8000)          /api/ml/health · predict · snapshot · crowd-dna · feedback · retrain
web/server.ts (Express :3000)          serves the React app, proxies /api/ml/*, optional /api/coach/advise (Gemini)
web/src/utils/network.ts               timetable, fares, journey search, train-load heuristic
web/src/utils/crowdModel.ts            live snapshot from the API, else bundled snapshot
web/src/utils/journeyEngine.ts         train cards and journey options shown in every tab
```

## 7. Project structure

```
chennai_metro_ml/
├── data/raw/                  Official CMRL fare chart and timetable PDFs
├── data/processed/            Generated dataset, fare matrix, commuter reports
├── models/                    Trained model + metadata (metrics)
├── build_network_data.py      PDFs → network.json
├── build_station_layouts.py   CMRL station pages → stationPlatforms.json, stationLayouts.json
├── build_bus_connections.py   CMRL feeder/multimodal pages → busConnections.json
├── generate_training_data.py  Synthetic training data
├── crowd_model.py             Features, training, evaluation, snapshot export
├── train_crowd_model.py       Train + save
├── ml_service.py              FastAPI service
├── predict_and_recommend.py   CLI: python predict_and_recommend.py Guindy Wednesday 09:30
├── requirements.txt
├── tests/test_ml_service.py   API tests: validation, closed hours, feedback, time dependence
└── web/
    ├── server.ts              Express server / API proxy
    ├── src/App.tsx            App shell, clock, trip plan
    ├── src/components/        Plan, train details, Map, Crowd trends, dialogs
    ├── src/utils/             network, crowdModel, journeyEngine, mlApi, timeManager, translations
    ├── src/data/              network.json, crowdSnapshot.json
    └── tests/planner.test.ts  Fares, validation, timetable, walking time, Tamil, model time-dependence
```

## 8. Running it

```bash
# Python (3.10+)
pip install -r requirements.txt
python build_network_data.py        # only needed if the PDFs change (add --ocr to re-read the image fare table; needs tesseract-ocr)
python build_station_layouts.py     # gates/platforms from CMRL station pages (--refresh to re-download)
python build_bus_connections.py     # feeder buses and nearby transport from CMRL pages (--refresh to re-download)
python generate_training_data.py
python train_crowd_model.py         # also refreshes web/src/data/crowdSnapshot.json

# Web (Node 20+)
cd web
npm install
npm run dev                         # http://localhost:3000 (starts ml_service.py if it is not running)
npm run build && npm start          # production build with compression
npm test                            # planner and API tests (incl. every station pair)
npm run lint                        # TypeScript check
```

- Python API tests (from the repository root): `pip install httpx`, then `python -m unittest discover -s tests -v`. They use the saved model and write feedback to a temporary file.
- To enable free-text answers in the train details, set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`) before `npm run dev`.
- The FastAPI docs are at `http://localhost:8000/docs`.

## 9. Limitations and next steps

- The crowd model needs real data: CMRL station entry/exit counts, or enough commuter reports, before its numbers can be trusted.
- Train load is a heuristic rather than a learned model.
- The timetable is generated from published first/last trains and headways, not from the full working timetable, so actual departures can differ by a minute or two.
- No live disruptions or service alerts.

## 10. Team

| Name | Register Number | Role / Contribution |
|---|---|---|
| **Nithin R V** | `211421104085` | Machine Learning Architecture, Frontend & API Development |
| *(Team Member 2)* | `Register Number` | Data Collection, Testing & Documentation |
| *(Team Member 3)* | `Register Number` | Platform Staging Research & UI/UX Design |

## 11. References

1. Chennai Metro Rail Limited: stations, timetables and fare chart — [chennaimetrorail.org](https://chennaimetrorail.org/)
2. scikit-learn: probability calibration — [scikit-learn.org/stable/modules/calibration.html](https://scikit-learn.org/stable/modules/calibration.html)
3. Platt, J. (1999). *Probabilistic Outputs for Support Vector Machines and Comparisons to Regularized Likelihood Methods.*
4. FastAPI — [fastapi.tiangolo.com](https://fastapi.tiangolo.com/)
