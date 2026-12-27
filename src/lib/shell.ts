import type { AppPlugin } from '@capacitor/app'
import type { BrowserPlugin } from '@capacitor/browser'
import type { LocalNotificationsPlugin } from '@capacitor/local-notifications'

interface Shell {
  Plugins: {
    App: AppPlugin
    Browser: BrowserPlugin
    LocalNotifications: LocalNotificationsPlugin
    /** Part of Capacitor itself. */
    SystemBars?: { setStyle(options: { style: 'DARK' | 'LIGHT' }): Promise<void> }
    /** Of our own (WidgetPlugin.java), from version 1.1 on. */
    Widget?: { show(options: { items: string }): Promise<void> }
  }
}

/**
 * The Android app (android/) is a window that opens this same site and lends it a few things of
 * the phone. It puts them on the page itself, so the site needs no code of Capacitor.
 */
export const shell = (globalThis as { Capacitor?: Shell }).Capacitor?.Plugins
