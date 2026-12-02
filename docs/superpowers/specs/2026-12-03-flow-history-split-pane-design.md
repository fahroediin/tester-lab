# Flow History Split-Pane & Log View Design (Opsi A)

**Goal:** Replace the vertically stacked Tree + History Table layout inside `#tabHistory` with a focused Split-Pane Explorer (`Project -> Suite -> User Story -> Acceptance Criteria -> Scenario`) paired with a mode toggle to switch cleanly into the chronological Execution History table (`Riwayat Eksekusi`), without adding extra top-level navigation tabs.

## UX Problems Addressed
1. **Mixed Jobs in One Scroll:** `#folderTree` (repository/hierarchy) and `#historyTableBody` (execution log) previously stacked vertically, pushing long lists off-screen and creating duplicate visual rows for the same scenarios.
2. **Weak Visual Hierarchy:** Project, Suite, User Story, Acceptance Criteria, and Scenario rows all looked nearly identical in contrast and typography.
3. **Inline Button Crowding:** Suite rows carried 5 inline buttons while the History table Action column (`width: 140px`) forced 3 buttons to stack vertically per row.

## Architecture (Opsi A)
- **Top Header Bar:**
  - Heading (`Repository & Riwayat Flow` / `Test Repository & History`) + concise 1-line hierarchy guide (`Project -> Suite -> User Story -> Acceptance Criteria -> Scenario`).
  - Segmented View Switcher: `Explorer Hierarki` (`explorer`, default) | `Riwayat Eksekusi` (`table`).
  - Primary `+ Project` button directly in the page header.
- **Toolbar:**
  - `#historySearchInput` (with search icon and clear placeholder), active scope/filter chip in log mode, status filter (`Riwayat Eksekusi`), and `Refresh`.
- **Mode 1 (`Explorer Hierarki` — Split Pane):**
  - **Left Master Pane (`#folderTree`):** Lightweight hierarchy navigator (`All Projects` + collapsible `Project` -> `Suite` rows + `Unassigned` / `Uncategorized` counts), preserving `.folder-row`, `.tree-row-name`, `.tree-row-actions` compatibility with zero inline action clutter.
  - **Right Detail Pane (`#explorerDetailPane`):** Displays focused workspace for the selected node:
    - *All Projects Overview:* Summary list/grid of Projects with suite shortcuts and `+ Suite` / `Open`.
    - *Project Detail:* Project header (`+ Suite`, `Rename`, `Delete`) + Suite cards (`US/AC/Scenario` counts, `Run`, `Run History`, `Open Suite`) + Project unassigned scenarios.
    - *Suite Detail:* Breadcrumb (`Project > Suite`), primary actions (`Run Suite`, `+ User Story`, `Run History`, `+ Scenario`, `Rename`, `Delete`), followed by structured **User Story cards** containing nested **Acceptance Criteria** slots (with linked Scenario + `TC ID` + status OR `+ Scenario` empty CTA), plus a `Without AC` section with drag/arrow reordering (or ordered scenario table for legacy non-US suites).
  - **Mobile (`<= 768px`):** Master pane shows full width; selecting a node opens Detail full width with a `Back` button (`44px` minimum touch targets, zero horizontal overflow).
- **Mode 2 (`Riwayat Eksekusi` — List / Index):**
  - Chronological table with bulk action bar, status filter, widened Action column (`min-width: 210px`) keeping `Edit TC / AC`, `View`, and `Delete` aligned on one row, and pagination.
