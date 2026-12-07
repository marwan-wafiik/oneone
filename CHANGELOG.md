# Changelog

## [2.0.0] - 2026-12-06
### Added
- **Bilingual RTL & Dual Theme UI**: Full English (`LTR`) and Arabic (`RTL`) interface with optional Arabic-Indic numeral formatting (`١٢٣`), Light & Dark themes, and `Cmd/Ctrl+K` command palette.
- **4-Level Priority System**: Upgraded schema, DB migration (`schema_migrations`), API, badges, charts, and filters from 3 levels to 4 (`Low`, `Medium`, `High`, `Critical` / `منخفضة`, `متوسطة`, `عالية`, `حرجة`), with exact `bundle["feature_names"]` vector alignment, probability distribution, rule-based factor explanation, `rule_baseline` fallback, and persistent synthetic-data disclosure.
- **Exact Arabic NLP & YOLO Contracts**:
  - Training-identical `normalize_arabic()` preprocessing and `MODEL_LABEL_TO_CATEGORY` mapping (`Traffic Issues -> sidewalk_obstruction`).
  - Top-3 class probabilities and `< 0.45` low-confidence warning flag.
  - Dynamic `<canvas>` bounding box overlay (`BBoxCanvasOverlay`) with hover inspection, toggle, and live threshold slider (default `0.25`).
  - Graceful `"unavailable"` handling for missing `.joblib` / `.pt` weights with mtime hot-reload support.
- **Google Maps Platform Operations**:
  - Live Geospatial Map (`@vis.gl/react-google-maps`) with `Supercluster` clustering, 2D canvas priority heatmap (`OverlayView`), hotspot radius zones, circle/polygon spatial selection with live area insights, Places API (New) autocomplete search, and marker detail drawer.
  - Interactive location picker with draggable pin, Places API (New) search, district shortcuts, and browser geolocation.
- **Synchronized Analytics, Inbox & Transparency Pages**:
  - 6 KPI sparkline cards + 5 Recharts visualizations synced with `GlobalFilterBar`.
  - Server-paginated, sortable Reports Inbox with bulk status updates and CSV export.
  - Model Center with honest metrics, limitations, and interactive NLP + Vision playground.
  - Complete Python (`app/`, `config/`, `scripts/`, `tests/`) + Node/SQLite fallback (`server/sqliteBackend.ts`) parity and automated test suites.
