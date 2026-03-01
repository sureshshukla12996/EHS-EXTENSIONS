# EHS-EXTENSIONS

A Chrome extension that opens a full-screen dashboard when the toolbar icon is clicked.  
Manage folders, tasks, and view daily/weekly/monthly data — all stored locally in your browser.

---

## Features

- **Full-screen Dashboard** — opens in a new tab on icon click
- **Folder Management** — create/edit/delete top-level folders on the Home view
- **Task Management** — add/edit/delete tasks inside folders or in Daily/Weekly/Monthly views
- **Status Toggle** — mark tasks as Pending or Completed
- **Persistent Storage** — all data saved to `chrome.storage.local`
- **Export / Import** — download a JSON backup or restore from one
- **Auto-export** — always-up-to-date backup blob; optional auto-download on every change

---

## Project Structure

```
EHS-EXTENSIONS/
├── manifest.json        # Manifest V3
├── background.js        # Service worker: icon click → open new tab
├── assets/
│   └── logo.png         # Extension logo (replace with your own)
└── app/
    ├── index.html       # Dashboard page
    ├── styles.css       # Styles
    └── app.js           # Application logic
```

---

## Installation (Load Unpacked)

1. Clone or download this repository.
2. *(Optional)* Replace `assets/logo.png` with your own 128×128 PNG logo.
3. Open **Chrome** and navigate to `chrome://extensions`.
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the root folder of this repository (the folder containing `manifest.json`).
6. The **EHS PRIVATE EXTENSIONS** icon will appear in the Chrome toolbar.

---

## Usage

| Action | How |
|--------|-----|
| Open dashboard | Click the extension icon in the Chrome toolbar |
| Navigate views | Use the top navigation buttons (Home / Daily Data / Weekly Data / Monthly Data) |
| Add a folder | Click **＋ Add New Folder** in the nav bar or the **＋ New Folder** button on any view |
| Open a folder | Click on any folder card on the Home view |
| Add a task | Click **＋ Add Task** in any view, or **＋ Add Task** inside a folder detail |
| Edit / Delete | Use the ✏ and 🗑 buttons on folder cards and task cards |
| Toggle task status | Click the circle on the left of a task card |
| Export data | Click **⬇ Export** in the header, or **⬇ Download latest backup** in the auto-export bar |
| Import data | Click **⬆ Import** in the header and choose a `.json` backup file |
| Auto-download on change | Enable the toggle in the auto-export bar (default OFF) |

---

## Data Storage

All data is stored in `chrome.storage.local` under the key `ehs_data`.  
The schema:

```json
{
  "folders":      [ { "id": "…", "name": "…", "tasks": [], "createdAt": "…" } ],
  "dailyTasks":   { "YYYY-MM-DD": [ task, … ] },
  "weeklyTasks":  { "YYYY-WNN":   [ task, … ] },
  "monthlyTasks": { "YYYY-MM":    [ task, … ] },
  "autoDownload": false
}
```

Each task object:

```json
{ "id": "…", "title": "…", "notes": "…", "status": "Pending|Completed", "createdAt": "…" }
```

---

## Credits

Made by **@Dhiraj Nishad**
