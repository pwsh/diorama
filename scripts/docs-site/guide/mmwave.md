# mmWave tuning & presence history

Placing an mmWave sensor on the plan is one job. *Tuning* it is a different one
— you want a dense readout, the sensor's own frame rather than the floor plan's,
and every knob the device actually exposes. That's what the technical editor is
for, and it's deliberately separate from the layout tools.

### Opening the editor

Select an mmWave sensor in the sidebar and click **🛠 Technical editor…**. It
opens as a large panel over the plan, in edit mode only.

![The five panes of the mmWave technical editor](img/mmwave-editor-panes.svg)

### Drawing inclusion and exclusion zones

The Zones pane gives the sensor **its own canvas, at its own zoom**. The sensor
sits at the origin with its field-of-view wedge and range rings around it, and
the view doesn't move when you pan or zoom the floor plan. That's the point: you
can zoom right into a doorway to place a zone edge without disturbing how you
were looking at the house.

- **Inclusion zones** are the areas you care about. **Exclusion (filter) zones** are the areas you want the sensor to ignore — a doorway into the hall, a window a neighbour walks past.
- Drag the vertex handles on the canvas, or type exact coordinates in the table beside it.
- **Edits are written when you let go**, not continuously while you drag, and Diorama briefly ignores the device's echo of your own write so a slow reply can't undo what you just did.
- Zones from Diorama's own sensor firmware have room for eight vertices each. Diorama respects that limit and the device's own "polygon ends here" convention on both read and write.

Live targets are drawn on this canvas twice: a **hollow ring** for what the
radar actually reported, and a **filled dot** for the smoothed position you see
on the plan. When those two disagree, that gap *is* the sensor's noise — which
is exactly what you want to see while deciding where a zone edge belongs.

### ESPHome's own LD2450 component

If your sensor runs ESPHome's built-in `ld2450` component (2026.11 or newer),
Diorama uses its newer entities automatically. Add them to your ESPHome YAML:

```yaml
text_sensor:                 # X and Y together, one per target
  - platform: ld2450
    target_1: { xy: { name: Target 1 XY } }
    target_2: { xy: { name: Target 2 XY } }
    target_3: { xy: { name: Target 3 XY } }

button:                      # optional: smoother movement while you look
  - platform: ld2450
    xy_unfiltered: { name: XY Unfiltered }

text:                        # optional: zones, one entry per zone
  - platform: ld2450
    polygon_zones:
      - { id: couch_zone, name: Couch Zone Polygon }

binary_sensor:               # one "Occupied" sensor per zone
  - platform: ld2450
    polygon_zones:
      - { polygon_zone_id: couch_zone, name: Couch Occupied }
```

Keep those names (you can change "Couch"), because Diorama matches each zone to
its sensor by name.

- **XY sensors** carry both coordinates from the same instant. The older separate X and Y sensors arrive one at a time, so a figure can briefly appear somewhere nobody was. When both exist, Diorama uses XY.
- **Polygon zones** can have 3 to 23 corners and any shape. The sensor checks them itself, ten times a second, so their occupancy is quick enough for automations. They appear in teal; draw and edit them like any other zone.
- **Turning a zone off** empties it on the sensor, because ESPHome has no separate switch. Diorama remembers the shape and puts it back when you turn it on again.
- **If the sensor refuses a shape**, its previous one comes back with a message. Corners must be in front of the sensor, up to 4.86 m to either side and 7.56 m away; anything beyond is moved to that edge.

Three options appear in the sensor's sidebar settings when they apply:

| Option | When to use it |
|---|---|
| **Mounted upside down** | People appear mirrored left to right. Swaps the XY positions and the polygon zones. |
| **Use separate X / Y** | Your ESPHome YAML corrects the X and Y sensors with filters, which XY doesn't get. |
| **Fast updates on screen** | Smoother movement whenever this floor is showing. See [About refresh rate](#about-refresh-rate). |

### Identifying objects

Radar sees a fan, a curtain and a pet the same way it sees you. The Objects pane
places **halos** — a position and a radius — around things that sit still, on
the same canvas, so the sensor stops reporting them as people. Drag them into
place and give each one an icon.

### Device settings — all of them

Diorama recognises the standard LD2450 entities by name, which is how zones and
targets appear without any setup. But firmware varies, and anything named
differently used to be invisible.

The Settings pane now lists **every entity on the bound device**, not just the
ones Diorama has names for, grouped by what they are:

| Type | You get |
|---|---|
| Number | An input |
| Switch | A toggle |
| Select | A dropdown |
| Button | A press |
| Anything else | A read-only readout |

So if your build exposes a resolution mode, a restart button or an update
interval, it's there.

### Diagnostics

Several things the device has always reported were shown nowhere. They're all in
the Diagnostics pane now: **radar processing time**, the **overload flag**,
presence, target count, and per-zone **still** and **moving** counts. Target
**angle** is there too — the device had been reporting it all along with nothing
reading it.

**Plan heading and mount angle appear side by side.** They are two independent
values on two different axes: heading is the yaw Diorama draws zones and the
sensor body in, and mount angle is the device's own number, which Diorama applies
as a downward tilt in the 3D view. Nothing keeps them in step and **they are not
expected to match** — they're shown together only because nothing else shows
both. (The firmware's own interpretation of mount angle isn't something Diorama
can verify, so the value is reported exactly as published.)

### About refresh rate

Diorama reads target coordinates fresh every frame and never slows them down.
What you see is as fast as Home Assistant delivers.

**ESPHome's built-in component** sends a position once a second by default. If
your sensor has the `xy_unfiltered` button, Diorama presses it for you to get
about ten a second:

- **While the technical editor is open** — always.
- **While the floor is on screen** — only if you turn on **Fast updates on screen** for that sensor. It's off by default because every position is Home Assistant traffic and, unless you exclude the sensor from the recorder, history. Think twice on a wall tablet that is always on.

It stops by itself within ten seconds of you looking away. Several screens share
the work instead of each pressing the button.

So instead of a control that would do nothing, the Targets pane shows the
**observed push rate** — measured by counting genuinely new readings, not
repeats — so "is my sensor actually slow?" becomes a question you can answer.

On other firmware the fix is upstream: ESPHome batches state updates to Home
Assistant (100 ms by default) and that batching is a firmware setting on the
device, not something a browser panel can reach. If your firmware exposes an
update-interval control, it will now appear in the Settings pane.

---

## Presence history

Diorama can build a **heat-map of where people have actually been**, from the
same mmWave positions — a picture of which parts of a room get lived in.

**It is off until you turn it on.** Placing or binding a sensor never starts
recording.

![How presence history is recorded](img/presence-history-flow.svg)

### What gets stored

Not a trail of your movements. Diorama divides the floor into 200 mm squares and
keeps **how many seconds were spent in each square, per hour**. Positions
themselves are never written down.

That distinction is what makes the feature practical as well as proportionate:

| | |
|---|---|
| One occupied hour | about 1.7 KB |
| A month | under 1 MB |
| If your sensor reports 10× faster | about the same size |

The last row is the useful one — size depends on how much of the floor was
walked on, not how chatty the sensor is.

### Seeing it

Turn on the **Presence history** layer (in Layers, under People & presence — it
starts off) and pick a range: last hour, today, 7 days or 30 days. Warmer areas
are where more time was spent. It's weighted by **time**, so standing at the
kettle for ten minutes reads hotter than walking past it fifty times.

Continuous time scrubbing and per-person heat-maps aren't built yet.

### Your data stays here

- **It never leaves the device.** It isn't synced to Home Assistant, isn't included when you export a configuration, and doesn't follow a config you copy or rename.
- **A recording badge is visible whenever it's on**, in every mode — including a wall tablet, where it matters most.
- **It expires by itself.** Old records are deleted after 30 days by default; you can change that.
- **You can erase it instantly.** *Delete all presence history* in Settings ▸ Integrations removes everything, immediately.

Two limits worth knowing. The per-sensor switches control **which sensors
contribute** from now on — they don't retract what a sensor already recorded,
because the stored squares don't remember which sensor saw them. And if you have
Diorama open in **two visible tabs at once**, both record, so shared time is
counted twice.
