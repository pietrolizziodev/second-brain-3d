# Graph file

The app reads one JSON file, `data/graph.json`. The importer writes it from a Markdown folder (in the page, **Open your notes** builds the same shape in memory), but anything that can produce this shape works: a wiki export, a script over your bookmarks, a database query.

```json
{
  "version": 1,
  "name": "My notes",
  "home": "Index",
  "notes": [
    {
      "id": "Projects/Boat",
      "title": "Boat",
      "folder": "Projects",
      "path": "Projects/Boat.md",
      "tags": ["wood", "summer"],
      "excerpt": "Plans for the dinghy.",
      "url": "https://example.org/boat"
    },
    { "id": "Index", "title": "Index" }
  ],
  "links": [{ "from": "Index", "to": "Projects/Boat" }],
  "missing": [{ "title": "Sail plan", "from": ["Projects/Boat"] }]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | no | Shown at the centre of the map |
| `home` | no | `id` of the note that gets a special place next to the centre |
| `notes[].id` | yes | Unique text; links refer to it |
| `notes[].title` | yes | Label and search text |
| `notes[].folder` | no | Groups notes. One level only: a folder becomes a galaxy, an arm, a cell |
| `notes[].path` | no | Shown above the title |
| `notes[].tags` | no | Without `#`. A tag appears on the map when at least two notes use it |
| `notes[].excerpt` | no | Preview, plain text |
| `notes[].url` | no | "Open" link; only `http(s)://` and `obsidian://` are accepted |
| `links[]` | no | Directed. Links to unknown ids are ignored |
| `missing[]` | no | Notes that others link to but nobody has written |

Limits: 8 folders have a place of their own and smaller ones share the eighth; the 48 most used tags and the 60 most wanted missing notes are drawn. Everything else is still in the note panel.

To use a file you made yourself, run `npm start -- --graph map.json`, or save it as `vault/graph.json` and run `npm start`.
