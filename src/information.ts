import type { Guide } from '../shared/about';

export const codeGuide: Omit<Guide, 'shortcuts'> = {
  description: 'Code editor',
  tutorials: [
    ['Open your work', 'Choose File → Open Folder to browse a project tree or Open File for a single document. Yedit remembers recent locations and restores your workspace.'],
    ['Choose a source type', 'New Source creates a blank tab. Open an existing file for language support in LaTeX, TikZ, MetaFont, Markdown, data formats and code.'],
    ['Edit and save locally', 'Save writes to the file you choose. Adjust autosave, snapshots, encodings, fonts, themes and panels in Settings.'],
    ['Preview or run', 'Render displays visual output. Run Build uses the active local build profile. Use the Python output panel for scripts. Safe Mode restricts local runners and Git changes until you trust the folder.'],
    ['Trace an error', 'Click an issue in the Task Console, LaTeX preview or Python output to go to its source line. For included files, Yedit opens the relevant project file.'],
    ['Find a command', 'Search the Command Palette by name. For example, search for Print to print the active source with your unsaved edits.'],
  ],
  shortcutTip: 'These are your current shortcuts. Change Quick Open, Command Palette, Prompt Studio, project search, outline, Zen mode and build shortcuts in Settings.',
  current: {
    New: ['Open Help & tutorials for projects, previews, builds and diagnostics. Read current and earlier release notes offline.'],
    Improved: ['View your configured shortcuts, copy your version from About and check for updates in a separate view.'],
    Fixed: ['Open Settings and the Command Palette with no tabs open. Choosing About with Enter now leaves it open.'],
  },
  history: [
    { version: '1.0.6', title: 'Print the active document', items: [
      'Choose File → Print or search for Print in the Command Palette. Quick Open keeps its shortcut.',
      'Print unsaved edits across the full document. Markdown keeps its formatting and code keeps its indentation.',
    ] },
    { version: '1.0.5', title: 'Jump to LaTeX and Python errors', items: [
      'Click an issue to open the source location, including files referenced by a build. The full build log stays available.',
      'Copy your version from About.',
    ] },
    { version: '1.0.2', title: 'Check for app updates', items: [
      'Check manually or opt into daily checks on supported editions. Downloads open only when requested.',
    ] },
    { version: '1.0.0', title: 'A complete local workbench', items: [
      'Open projects and restore source files across sessions. Edit LaTeX, TikZ, MetaFont, Markdown, JSON, YAML, Python, Fortran, web files and plain text.',
      'Inspect XeLaTeX and LuaLaTeX PDFs, MetaFont proofs, TTF conversions, Python output and exportable previews.',
      'Customize source types, autosave, encoding, panels, editor styling and shortcuts.',
    ] },
    { version: '0.3.3', title: 'Source and preview', items: ['Browse project folders, edit source files and check output in the companion preview.'] },
  ],
};
