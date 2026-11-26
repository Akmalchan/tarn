/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

/**
 * Every word Tarn shows, in English: the source every translation follows.
 * Keys are grouped by where the words appear. `{name}` placeholders are
 * filled in by t(); keep them, in whatever order the language needs.
 * No plural forms: wording never depends on a count.
 */
export const en = {
  // Shared
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.add': 'Add',
  'common.remove': 'Remove',
  'common.settings': 'Settings',
  'common.openSettings': 'Open settings',

  // A change that couldn't be stored (settings/problems.ts)
  'saving.failed': 'Your last change couldn’t be saved. Try again in a moment.',
  'saving.stale': 'Tarn was updated. Reload to keep saving changes.',
  'saving.reload': 'Reload',

  // First-run tip above the settings button
  'tip.title': 'Make it yours',
  'tip.body':
    'Wallpapers, clock faces and widgets live here. While settings are open, drag widgets to move them.',
  'tip.gotIt': 'Got it',
  'tip.skip': 'Skip',
  'tip.back': 'Back',
  'tip.next': 'Next',
  'tip.done': 'Done',
  'tip.step': 'Step {n} of {count}',
  'tip.footer.title': 'Hide Chrome’s footer',
  'tip.footer.body':
    'Chrome adds a bar at the bottom of this page. Click Customize Chrome in it, then turn off the footer at the bottom of the panel.',
  'tip.pin.title': 'Unpin from the toolbar',
  'tip.pin.body':
    'Chrome pinned Tarn next to the address bar. Don’t need it there? Right-click its icon and choose Unpin.',
  'tip.bookmarks.title': 'Your bookmarks bar',
  'tip.bookmarks.body':
    'Chrome hides it on new tabs. Press {keys} to keep it on every page.',
  'tip.art.unpin': 'Unpin',

  // Widget names, also their default headings
  'widget.favorites': 'Bookmarks',
  'widget.notes': 'Notes',
  'widget.tasks': 'Tasks',
  'widget.focus': 'Timer',
  'widget.weather': 'Weather',
  'widget.calendar': 'Calendar',
  'widget.code': 'Custom',

  // Arranging widgets (settings open)
  'board.hint': 'Drag to rearrange · drag a corner to resize',
  'board.movable': 'movable widget',
  'board.position':
    '{name}, {index} of {count}. Drag, or use the arrow keys, to move it; plus and minus change its size.',
  'board.moved': '{name} moved to {position} of {count}.',
  'board.removed': '{name} removed.',
  'board.name': 'Name',
  'board.rename': 'Rename',
  'board.removeWidget': 'Remove {name}',
  'board.confirmRemove': 'Confirm removing {name}',
  'board.resized': 'Size of {name}: {size}.',

  // Notes
  'notes.placeholder': 'Write something…',

  // Tasks
  'tasks.add': 'Add a task',
  'tasks.new': 'New task',
  'tasks.task': 'Task',
  'tasks.done': 'Done',
  'tasks.notDone': 'Not done',
  'tasks.lists': 'Lists',
  'tasks.newList': 'New list',
  'tasks.renameList': 'Rename',
  'tasks.deleteList': 'Delete list',
  'tasks.deleteSure': 'Delete it and its tasks',
  'tasks.listName': 'List name',

  // First content of the start widgets (widgets/start.ts)
  'start.note': 'Welcome to Tarn.\nWrite anything here.',

  // Focus timer
  'focus.start': 'Start',
  'focus.pause': 'Pause',
  'focus.resume': 'Resume',
  'focus.reset': 'Reset',
  'focus.break': 'Break time',
  'focus.timeLeft': 'Time left',
  'focus.length': 'Timer length, editable',
  'focus.change': 'Click to change',
  'focus.paused': 'Paused',
  'focus.endsAt': 'Ends at {time}',
  'focus.since': 'since {date}',
  'focus.more': 'Timer options',
  'focus.days.edit': 'Change the day',
  'focus.days.title': 'Count the days',
  'focus.days.name': 'Name',
  'focus.days.day': 'Day',
  'focus.days.back': 'Back to timer',

  // Favorites
  'favorites.empty': 'Open settings to add your sites.',
  'favorites.addSite': 'Add a site',
  'favorites.editSite': 'Edit {title}',
  'favorites.removeSite': 'Remove {title}',
  'favorites.addTitle': 'Add a Site',
  'favorites.editTitle': 'Edit Site',
  'favorites.name': 'Name',
  'favorites.namePlaceholder': 'Shown under the icon',
  'favorites.address': 'Address',
  'favorites.badAddress': 'That doesn’t look like a web address.',
  'favorites.more': 'More',
  'favorites.icon': 'Icon',
  'favorites.chooseIcon': 'Choose an image',
  'favorites.badIcon': 'That image can’t be used.',
  'favorites.folderLabel': 'Folder',
  'favorites.noFolder': 'None',
  'favorites.newFolder': 'New folder',
  'favorites.folder': 'Folder',
  'favorites.openFolder': 'Open {title}',
  'favorites.editFolder': 'Edit {title}',
  'favorites.folderName': 'Folder name',
  'favorites.removeFolder': 'Remove {title} and its sites',
  'favorites.confirmRemoveFolder': 'Confirm removing {title} and its sites',
  'favorites.movable': 'movable site',
  'favorites.moved': '{title} moved to {position} of {count}.',
  'favorites.movedInto': '{title} moved into {folder}.',

  // Weather
  'weather.empty': 'See the weather where you are, or anywhere.',
  'weather.choose': 'Choose a Place',
  'weather.add': 'Add a place',
  'weather.change': 'Change place',
  'weather.city': 'City',
  'weather.search': 'Search for a city',
  'weather.useLocation': 'Use My Location',
  'weather.myLocation': 'My Location',
  'weather.privacy':
    'City search goes to Open-Meteo. Forecasts come from {provider}. Only the place you choose is sent, rounded to about a kilometer, and only to get its weather.',
  'weather.providerGoogle': 'Google, with your API key',
  'weather.noPlaces': 'No places by that name.',
  'weather.cantSearch': 'Can’t search right now.',
  'weather.locationDenied':
    'Location wasn’t allowed. You can search for a city instead.',
  'weather.finding': 'Finding you…',
  'weather.locationFailed':
    'Couldn’t find your location. Try searching instead.',
  'weather.now': 'Now',
  'weather.today': 'Today',
  'weather.highLow': 'H {high} L {low}',
  'weather.by': 'Weather by',
  'weather.checkKey': 'Check the Google API key in Settings',
  'weather.unavailable': 'Can’t get the weather right now',
  'weather.offline': 'Offline · updated {hours} h ago',
  'weather.clear': 'Clear',
  'weather.partly': 'Partly cloudy',
  'weather.cloudy': 'Cloudy',
  'weather.fog': 'Fog',
  'weather.drizzle': 'Drizzle',
  'weather.rain': 'Rain',
  'weather.sleet': 'Sleet',
  'weather.snow': 'Snow',
  'weather.storm': 'Thunderstorm',
  'weather.wind': 'Windy',
  'calendar.previous': 'Previous month',
  'calendar.next': 'Next month',
  'calendar.today': 'Today',

  // Toolbar popup
  'popup.newTab': 'Tarn new tab',
  'popup.on': 'New tabs open Tarn.',
  'popup.off': 'New tabs open the default page.',
  'popup.takeover': 'Other new tab taking over?',
  'popup.firefox':
    'In Firefox, turn Tarn off from Add-ons and themes (about:addons).',

  // Switching off other new-tab extensions
  'takeover.permissionTitle': 'Make Tarn your new tab',
  'takeover.permissionBody':
    'Only one extension can control the new tab page. Tarn can switch the others off for you, and switch them back on whenever you turn Tarn off.',
  'takeover.allow': 'Allow Tarn to manage extensions',
  'takeover.denied': 'Permission was not granted. You can try again anytime.',
  'takeover.confirmNote':
    'Your browser will ask you to confirm. Tarn only switches extensions on or off when you ask it to.',
  'takeover.doneTitle': 'Tarn is your new tab',
  'takeover.doneBody':
    'The selected extensions are switched off. Turn Tarn off from its toolbar button anytime and they come back.',
  'takeover.openNewTab': 'Open a new tab',
  'takeover.clearTitle': 'All clear',
  'takeover.clearBody':
    'No other extensions are switched on, so Tarn already owns the new tab.',
  'takeover.chooseTitle': 'Switch off other new tabs',
  'takeover.chooseBody':
    'The ones that look like new-tab extensions are already selected. Turning Tarn off later switches them back on.',
  'takeover.newTabTag': 'New tab',
  'takeover.noneTitle': 'No other new tab found',
  'takeover.noneBody':
    'None of your extensions looks like a new tab page. If one still takes over, show all extensions and pick it.',
  'takeover.showAll': 'Show all extensions',
  'takeover.showNewTabs': 'Show only new tabs',
  'takeover.switchOff': 'Switch off and use Tarn',

  // Settings panel: shared
  'panel.search': 'Search',
  'panel.searchSettings': 'Search settings',
  'panel.searchWallpapers': 'Search Wallpapers',
  'panel.searchClocks': 'Search Clocks',
  'panel.searchAdvanced': 'Search Advanced',
  'panel.noSettings': 'No settings match “{query}”.',
  'panel.noWallpapers': 'No wallpapers match “{query}”.',
  'panel.noClocks': 'No clocks match “{query}”.',
  'panel.clockColor': 'Color',
  'panel.clockColor.auto': 'Auto',
  'panel.clockColor.light': 'Light',
  'panel.clockColor.dark': 'Dark',
  'panel.clockColor.custom': 'Custom',
  'panel.clockColor.more': 'More colors',
  'panel.results': 'Results',
  'panel.undo': 'Undo',
  'panel.none': 'None',
  'panel.showAll': 'Show All',

  // Settings panel: page titles
  'panel.page.wallpapers': 'Wallpapers',
  'panel.page.clock': 'Clock',
  'panel.page.widgets': 'Widgets',
  'panel.page.language': 'Language',
  'panel.page.advanced': 'Advanced',

  // Settings panel: home
  'panel.wallpaper': 'Wallpaper',
  'panel.clock': 'Clock',
  'panel.for': 'for {browser}',
  'panel.version': 'Version {version}',
  'panel.privacy': 'Privacy',
  'panel.source': 'Source code',

  // Settings panel: clock faces
  'panel.face.center': 'Classic',
  'panel.face.bold': 'Bold',
  'panel.face.minimal': 'Minimal',
  'panel.face.serif': 'Serif',
  'panel.face.stacked': 'Stacked',
  'panel.face.outline': 'Outline',
  'panel.face.pixel': 'Pixel',
  'panel.face.glass': 'Glass',
  'panel.face.rounded': 'Rounded',
  'panel.face.analog': 'Analog',
  'panel.face.flip': 'Flip',
  'panel.face.lcd': 'LCD',
  'panel.face.neon': 'Neon',
  'panel.face.fraktur': 'Fraktur',
  'panel.face.gotisch': 'Gotisch',
  'panel.face.none': 'None',
  'panel.face.off': 'Off',

  // Settings panel: wallpapers and photos
  'panel.addPhoto': 'Add Photo…',
  'panel.yourPhotos': 'Your Photos',
  'panel.live': 'Live',
  'panel.photo': 'Photo',
  'panel.kind.live': 'Live',
  'panel.kind.liveLabel': 'Animated wallpaper',
  'panel.deletePhoto': 'Delete',
  'panel.deletePhotoNamed': 'Delete {name}',
  'panel.photoAdded': 'Added to Your Photos',
  'panel.photoDeleted': '{name} deleted',
  'panel.photoNotImage': 'That file isn’t an image.',
  'panel.photoTooLarge': 'That image is too large (over 50 MB).',
  'panel.photoCantOpen': 'That image couldn’t be opened.',
  'panel.photoCantAdd': 'That image couldn’t be added.',

  // Settings panel: widgets
  'panel.widgets.onTab': 'On your tab',
  'panel.widgets.dragNote':
    'While this panel is open, drag widgets on your tab to move them.',
  'panel.widgets.empty':
    'No widgets. The page stays calm: just the wallpaper and the clock.',
  'panel.widgets.add': 'Add a widget',
  'panel.widgets.full': 'That’s the most a page can hold.',
  'panel.widgets.added': '{name} added',
  'panel.widgets.removed': '{name} removed',
  'panel.widgets.nameOf': 'Name of {name}',
  'panel.widgets.sizeOf': '{name} size',
  'panel.size.s': 'Small',
  'panel.size.m': 'Medium',
  'panel.size.l': 'Large',
  'panel.size.xl': 'Extra large',
  'panel.widgetAbout.favorites': 'Your sites, one click away',
  'panel.widgetAbout.notes': 'A note that stays on this computer',
  'panel.widgetAbout.tasks': 'A short to-do list',
  'panel.widgetAbout.weather': 'Today and the week ahead',
  'panel.widgetAbout.calendar': 'This month at a glance',
  'panel.widgetAbout.focus': 'A countdown, any length you like',
  'panel.widgetAbout.code': 'Your own shader code',

  // Settings panel: language
  'panel.language.auto': 'Same as browser',
  'panel.language.note':
    'Same as browser follows your browser’s language when Tarn supports it, and English otherwise.',

  // Settings panel: advanced
  'panel.appearance': 'Appearance',
  'panel.appearance.mode': 'Mode',
  'panel.appearance.auto': 'Auto',
  'panel.appearance.light': 'Light',
  'panel.appearance.dark': 'Dark',
  'panel.appearance.note':
    'Settings, menus and sheets. Auto follows your system; the wallpaper keeps its own colors.',
  'panel.tab': 'Tab',
  'panel.tab.icon': 'Tab icon',
  'panel.tab.noteNone': 'New tabs show no icon.',
  'panel.weather.provider': 'Provider',
  'panel.weather.providerLabel': 'Weather provider',
  'panel.weather.apiKey': 'API Key',
  'panel.weather.pasteKey': 'Paste key',
  'panel.weather.unitsLabel': 'Temperature units',
  'panel.weather.auto': 'Auto',
  'panel.weather.noteOpenMeteo':
    'Free, no key needed. Weather is only fetched for Weather widgets you add, about every 30 minutes while a tab is open.',
  'panel.weather.noteGoogle':
    'Requests are billed to your key’s Google Cloud project, which needs the Weather API turned on. The key stays on this computer.',
  'panel.weather.restrictKey':
    'In Google Cloud, restrict the key to the Weather API.',
  'panel.weather.noKeyHere':
    'This computer has no key yet, so weather comes from Open-Meteo.',
  'panel.weather.keySaved': 'API key saved',
  'panel.weather.keyRemoved': 'API key removed',
  'panel.keys': 'Keyboard',
  'panel.keys.shortcuts': 'Keyboard shortcuts',
  'panel.keys.note':
    'A new tab starts with the cursor in the address bar, so click the page once first.',
  'panel.backup': 'Backup',
  'panel.backup.export': 'Export Backup',
  'panel.backup.import': 'Import Backup',
  'panel.backup.note':
    'A backup is one .json file with your settings and what’s in your widgets. Importing one never turns Tarn on or off.',
  'panel.reset': 'Reset Settings',
  'panel.reset.ask': 'Reset settings?',
  'panel.reset.detail':
    'Wallpaper, clock, search box, weather and tab icon go back to how Tarn starts. Your widgets, bookmarks and notes stay as they are.',
  'panel.reset.go': 'Reset',
  'panel.reset.done': 'Settings reset',
  'panel.backup.search': 'Back up and restore',
  'panel.backup.saved': 'Backup saved',
  'panel.backup.cantSave': 'The backup couldn’t be saved',
  'panel.backup.notBackup': 'That file isn’t a Tarn backup',
  'panel.backup.imported': 'Backup imported',
  'panel.previous': 'Previous Setups',
  'panel.previous.app': 'Tarn {version}',
  'panel.previous.note':
    'Tarn keeps your setup from before each of its last updates. Click one to go back to it.',
  'panel.previous.restored': 'Setup restored',
  'panel.json.file': 'settings.json',
  'panel.json.hint': 'Edit, then apply. Invalid values fall back to defaults.',
  'panel.json.apply': 'Apply',
  'panel.json.applied': 'Applied.',
  'panel.json.invalid': 'Not valid JSON: {error}',
  'panel.about': 'About',
  'panel.about.version': 'Version',
  'panel.about.diagnostics': 'Copy diagnostics',
  'panel.about.copied': 'Diagnostics copied',
  'panel.about.cantCopy': 'Couldn’t copy. Use settings.json instead.',
  'panel.about.search': 'About Tarn',
  'panel.about.feedback': 'Send feedback',
  'panel.about.licenses': 'Licenses',
  'panel.about.note':
    'Send feedback opens a new GitHub issue with your version and browser filled in. Nothing is sent until you submit it. Copy diagnostics copies the version, browser and settings, for bug reports.',
  'panel.whatsNew': 'What’s new',
  'panel.whatsNew.unseen': 'New',
  'panel.rate': 'Rate Tarn',
  'whatsNew.v1_0_2.wallpapers':
    'Ten new wallpapers, among them Dusk, Brocade, Chrome and Dune; Canopy is a new picture.',
  'whatsNew.v1_0_2.tasks': 'Tasks can hold several lists, as tabs on a folder.',
  'whatsNew.v1_0_2.timer':
    'The Timer is a ring with quick lengths, and can count the days to a date.',
  'whatsNew.v1_0_2.command':
    'A hidden command line: press / to add a task or a note, start the timer or change the wallpaper.',
  'whatsNew.v1_0_2.glass':
    'Frosted glass behind widgets is smoother and lighter on the graphics chip.',
  'whatsNew.v1_0_1.fixes': 'Bug fixes and optimizations.',
  'whatsNew.v1_0_0.wallpapers':
    'Sixteen live wallpapers, each with a gauge for how much it asks of your computer.',
  'whatsNew.v1_0_0.appearance':
    'Light or dark: settings, menus and sheets follow your system, or pick one in Advanced.',
  'whatsNew.v1_0_0.guide':
    'A short first-run guide: hide Chrome’s footer, unpin Tarn from the toolbar, keep your bookmarks bar.',
  'whatsNew.v1_0_0.saves':
    'Notes, places and bookmarks are kept even when a save is interrupted.',
  'whatsNew.v0_1_0.wallpapers':
    'Living wallpapers, drawn by your graphics chip. They rest when you look away.',
  'whatsNew.v0_1_0.widgets':
    'A clock, a search box like your browser’s own, and widgets: bookmarks, notes, tasks, calendar, timer and weather.',
  'whatsNew.v0_1_0.keys':
    'Keyboard shortcuts: ⌘K or Ctrl+K to search, Option or Alt + 1–9 to open a bookmark, ? for the rest.',
  'whatsNew.v0_1_0.private':
    'Ten languages, no account and no tracking. Your setup stays on your computer.',

  // Settings polish (2026-10-14)
  'panel.searchWidgets': 'Search Widgets',
  'panel.searchLanguages': 'Search Languages',
  'panel.noWidgets': 'No widgets match “{query}”.',
  'panel.noLanguages': 'No languages match “{query}”.',
  'panel.widgets.addHint': 'Drag one onto your page, or click to add it.',
  'panel.load': 'Load on your computer: {level}',
  'panel.load.still': 'none, it’s a still image',
  'panel.load.light': 'light',
  'panel.load.medium': 'medium',
  'panel.load.heavy': 'higher',
  'panel.examples': 'Example setups',
  'panel.examples.note':
    'Try a ready-made page with sample content. Undo brings your own widgets back.',
  'panel.examples.shown': '{name} shown',
  'panel.examples.back': 'Back to my widgets',
  'panel.examples.keep': 'Keep this setup',
  'panel.examples.backDone': 'Your widgets are back',
  'panel.examples.bookmarks': 'Just bookmarks',
  'panel.examples.notes': 'Notes and tasks',
  'panel.examples.starter': 'Starter',
  'panel.examples.planner': 'Planner',
  'panel.examples.everything': 'Everything',
  'panel.examples.folderWork': 'Work',
  'panel.examples.folderLearn': 'Learn',
  'panel.examples.task1': 'Reply to messages',
  'panel.examples.task2': 'Book the dentist',
  'panel.examples.task3': 'Water the plants',
  'panel.tab.browser': 'Browser',
  'panel.tab.custom': 'Your own',
  'panel.tab.change': 'Change image',
  'panel.tab.noteBrowser': 'New tabs show your browser’s own new-tab icon.',
  'panel.tab.noteCustom':
    'New tabs show your image. It stays on this computer.',
  'panel.tab.badImage': 'That image can’t be used.',

  // Search box
  'panel.page.search': 'Search',
  'panel.search.box': 'Search box',
  'panel.search.show': 'Show',
  'panel.search.hide': 'Hide',
  'panel.search.shown': 'On',
  'panel.search.hidden': 'Off',
  'panel.search.boxNote':
    'Under the clock, like your browser’s own. Searches go to your browser’s search engine.',
  'panel.search.buttons': 'Buttons',
  'panel.search.voice': 'Voice search',
  'panel.search.lens': 'Google Lens',
  'panel.search.ai': 'AI Mode',
  'panel.search.on': 'On',
  'panel.search.off': 'Off',
  'panel.search.buttonsNote':
    'Nothing is sent until you press one. Voice turns your speech into text through your browser, which sends it to Google. Lens sends an image to Google Lens only when you drop, pick or paste one. AI Mode opens your question in Google’s AI Mode.',
  'search.placeholder': 'Search or type a URL',
  'search.voice': 'Search by voice',
  'search.lens': 'Search with Google Lens',
  'search.openSite': 'Open site',
  'search.searchWeb': 'Search the web',
  'command.title': 'Command line',
  'command.hint': 'Type a command',
  'command.task': 'Add a task',
  'command.note': 'Add a line to Notes',
  'command.timer': 'Start the timer',
  'command.wallpaper': 'Change the wallpaper',
  'command.addTo': 'Add to {name}',
  'command.added': 'Added to {name}',
  'command.started': 'Timer started',
  'command.noWidget': 'No {name} widget on this page',
  'command.timerHint': 'Minutes, like 25 or 12:30',
  'command.full': 'No room left there',
  'panel.search.style': 'Look',
  'panel.search.auto': 'Auto',
  'panel.search.light': 'Light',
  'panel.search.dark': 'Dark',
  'panel.search.glass': 'Glass',
  'search.aiMode': 'AI Mode',
  'search.close': 'Close',
  'search.lensTitle': 'Search any image with Google Lens',
  'search.lensDrop': 'Drag an image here or',
  'search.lensUpload': 'upload a file',
  'search.lensOr': 'OR',
  'search.lensLink': 'Paste image link',
  'search.lensSearch': 'Search',
  'search.lensBadLink': 'That doesn’t look like an image link.',
  'search.lensNotImage': 'That file isn’t an image.',
  'search.speakNow': 'Speak now',
  'search.stopListening': 'Stop listening',
  'search.noSpeech': 'Didn’t catch that.',
  'search.voiceFailed': 'Voice search isn’t working right now.',
  'search.micDenied': 'Tarn can’t use the microphone.',
  'search.micDeniedHint':
    'Allow it for Tarn in your browser’s site settings, then try again.',
  'keys.title': 'Keyboard shortcuts',
  'keys.search': 'Search',
  'keys.sites': 'Open a bookmark',
  'keys.help': 'Show shortcuts',
  'keys.leave': 'Leave a text field',
  'keys.or': 'or',
  // Key names on keycaps (a Mac shows symbols instead)
  'keys.ctrl': 'Ctrl',
  'keys.alt': 'Alt',
  'keys.shift': 'Shift',
  'keys.esc': 'Esc',
  // The new tab page's title, in the tab strip
  'page.newTab': 'New Tab',

  // Custom widgets (the panel's Custom widgets section and the tile)
  'code.example.equalizer': 'Equalizer',
  'code.example.aurora': 'Aurora',
  'code.example.synthwave': 'Synthwave',
  'code.example.galaxy': 'Galaxy',
  'code.example.clock': 'Clock',
  'code.example.liquid': 'Liquid',
  'code.errorLine': 'Line {line}: {message}',
  'code.missing': 'Write a widget function to draw here',
  'code.heavy': 'Paused: too heavy for this computer',
  'code.run': 'Run anyway',
  'code.unavailable': "This browser can't draw custom widgets",
  'code.newer': 'Made with a newer Tarn',
  'panel.custom': 'Custom widgets',
  'panel.custom.lead':
    'Draw your own widget with a few lines of shader code. Drag an example onto your tab to place it, or press + to add it at the end.',
  'panel.custom.dragHint': 'Drag onto your tab, or click to add',
  'panel.custom.about': 'Code your own: visualizers, animations, clocks',
  'panel.custom.scratch': 'Start from scratch',
  'panel.custom.scratchNote': 'A blank one, with comments',
  'panel.custom.addExample': 'Add {name}',
  'panel.custom.copyAi': 'Copy instructions for an AI',
  'panel.custom.copyAiNote': 'Paste into any AI chat with your idea',
  'panel.custom.copiedShort': 'Copied',
  'panel.custom.copied': 'Instructions copied. Add your idea at the end.',
  'panel.custom.yours': 'Your custom widgets',
  'panel.custom.edit': 'Edit code',
  'panel.custom.done': 'Done',
  'panel.custom.codeOf': 'Code of {name}',
  'panel.custom.live': 'Changes show on your tab as you type.',
  'panel.custom.how': 'How it works',
  'panel.custom.rule1':
    'Write vec4 widget(vec2 uv, float t). It runs for every pixel of the tile and returns a color and how solid it is.',
  'panel.custom.rule2':
    'uv is where the pixel is: (0, 0) is the middle, and y goes from -0.5 to 0.5. t is time in seconds.',
  'panel.custom.rule3':
    "uColors[0] to uColors[3] are the wallpaper's colors and uInk is the text color, so a widget matches any wallpaper. uMouse and uDate are there too.",
  'panel.custom.rule4': 'Shadertoy code with mainImage works as is.',
  'panel.custom.rule5':
    'Only math: no pictures, no internet. A widget too heavy for the computer pauses.',
} as const satisfies Record<string, string>;

export type MessageKey = keyof typeof en;

/** A complete translation: every key, as plain text. */
export type Catalog = Readonly<Record<MessageKey, string>>;
