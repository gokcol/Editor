import type { Guide } from '../../shared/about';

const mac = navigator.platform.startsWith('Mac');
const key = (letter: string, shift = false) => (mac ? (shift ? '⇧⌘' : '⌘') : (shift ? 'Ctrl+Shift+' : 'Ctrl+')) + letter;

export const textGuide: Guide = {
  description: 'Text editor',
  tutorials: [
    ['Open a file or folder', 'Drag a file into 7TXT or choose File → Open. Open a folder to browse it in Files. Use the star to bookmark a folder.'],
    ['Organize your tabs', 'Choose Text or Markdown from the New tab menu. Drag tabs to reorder them. The list beside the tabs lets you jump between documents or close several at once.'],
    ['Write in Markdown', 'Use Source for plain Markdown, Split to see both views or Preview to read. Choose Edit in Preview to format text. Right-click tables and lists for more commands. Choose Done to return to reading.'],
    ['Read and annotate', 'Open a PDF or image in the viewer to add local highlights and notes. In Markdown, try Focused Reading to hide the editing controls.'],
    ['Save and recover', 'Choose an encoding before reopening or saving a file. Open Local Document Timeline to restore an earlier snapshot. Save drafts to a file to keep a permanent copy.'],
    ['Print or export', 'File → Print includes unsaved edits. For a formatted copy of a Markdown file, use Export HTML or Export PDF.'],
  ],
  shortcuts: () => [
    ['New text tab', key('N')], ['New Markdown tab', key('N', true)],
    ['Open a file', key('O')], ['Open a folder', key('O', true)],
    ['Save', key('S')], ['Save As', key('S', true)], ['Print', key('P')],
    ['Close current tab', key('W')], ['Find', key('F')], ['Go to line', key('L')],
    ['Quick switcher', key('K')], ['Command Palette', key('P', true)], ['Toggle Files sidebar', key('B', true)],
    ['Source view', key('1')], ['Split Markdown preview', key('2')], ['Markdown preview', key('3')], ['Edit formatted Markdown', key('4')],
    ['Undo', key('Z')], ['Settings', key(',')], ['Leave Focused Reading or Zen mode', 'Esc'],
  ],
  shortcutTip: 'Search the Command Palette for export, typography, reflow, themes and document tools.',
  current: {
    New: ['Find tutorials, keyboard shortcuts and offline release notes in Help. Adjust your theme, interface size and writing preferences together in Settings.'],
    Improved: ['Copy your version from About and check for updates in a separate view. Daily checks are optional.'],
    Fixed: ['Keep your selection when returning from Help or the Command Palette, including in Visual Markdown.'],
  },
  history: [
    { version: '1.0.6', title: 'Printing fixes', items: [
      'Print the full text of unsaved documents without blank pages.',
      'Long Markdown documents print across pages and keep your current view open.',
    ] },
    { version: '1.0.5', title: 'Keep your place in Markdown', items: [
      'Switch between Source, Split, Preview and Edit at the same passage.',
      'Copy your installed version from About.',
    ] },
    { version: '1.0.4', title: 'Visual Markdown editing', items: [
      'Choose Edit in Preview to format text. Switching views preserves your Markdown.',
      'Right-click tables and lists for editing commands. Click a link to edit, open or remove it.',
      'Use the magnifying glass to find and replace in the formatted document.',
    ] },
    { version: '1.0.3', title: 'A simpler file toolbar', items: [
      'Use New for Text or Markdown and Open for files or recent documents. Save As is in File and the Command Palette.',
    ] },
    { version: '1.0.2', title: 'Check for app updates', items: [
      'Check manually or opt into a quiet daily notice on supported editions. Downloads require your confirmation.',
    ] },
    { version: '1.0.0', title: 'An everyday workspace', items: [
      'Reorder tabs, close several at once and restore your workspace. Browse folders, recents and bookmarks.',
      'Read Markdown tables, resize the preview, use Focused Reading and export PDF or HTML.',
      'Annotate PDFs and images. Customize fonts, writing surfaces, themes, line numbers and encodings.',
    ] },
    { version: '0.1.10', title: 'The first editor', items: ['Edit text and Markdown, save locally and browse files in the sidebar.'] },
  ],
};
