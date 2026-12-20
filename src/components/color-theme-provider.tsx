import { useEffect, useState } from "react";
import { COLOR_THEMES, GLASS_WALLPAPERS, ColorThemeProviderContext, type ColorTheme, type GlassWallpaper } from "./color-theme-context";

type ColorThemeProviderProps = {
  children: React.ReactNode
  defaultTheme?: ColorTheme
  defaultWallpaper?: GlassWallpaper
  storageKey?: string
  wallpaperStorageKey?: string
}

export function ColorThemeProvider({
  children,
  defaultTheme = "zinc",
  defaultWallpaper = "/bg-glass-1.jpg",
  storageKey = "taskpilot-color-theme",
  wallpaperStorageKey = "taskpilot-glass-wallpaper",
}: ColorThemeProviderProps) {
  const [colorTheme, setColorThemeState] = useState<ColorTheme>(() => {
    try {
      const stored = localStorage.getItem(storageKey)
      if (stored && COLOR_THEMES.includes(stored as ColorTheme)) {
        return stored as ColorTheme
      }
    } catch { /* Storage can be unavailable in private or restricted browsing. */ }
    return defaultTheme
  })

  const [glassWallpaper, setGlassWallpaperState] = useState<GlassWallpaper>(() => {
    try {
      const stored = localStorage.getItem(wallpaperStorageKey)
      if (stored && GLASS_WALLPAPERS.includes(stored as GlassWallpaper)) {
        return stored as GlassWallpaper
      }
    } catch { /* Storage can be unavailable in private or restricted browsing. */ }
    return defaultWallpaper
  })

  useEffect(() => {
    const root = window.document.documentElement
    COLOR_THEMES.forEach((t) => {
      if (t !== "zinc") root.classList.remove(`theme-${t}`)
    })
    if (colorTheme !== "zinc") {
      root.classList.add(`theme-${colorTheme}`)
    }
  }, [colorTheme])

  useEffect(() => {
    const root = window.document.documentElement
    // Thêm ?v=3 để xóa cache trình duyệt, đảm bảo load đúng bộ sưu tập mới
    root.style.setProperty("--glass-bg-image", `url('${glassWallpaper}?v=3')`)
  }, [glassWallpaper])

  const setColorTheme = (theme: ColorTheme) => {
    try { localStorage.setItem(storageKey, theme) } catch { /* Storage can be unavailable in private or restricted browsing. */ }
    setColorThemeState(theme)
  }

  const setGlassWallpaper = (wallpaper: GlassWallpaper) => {
    try { localStorage.setItem(wallpaperStorageKey, wallpaper) } catch { /* Storage can be unavailable in private or restricted browsing. */ }
    setGlassWallpaperState(wallpaper)
  }

  return (
    <ColorThemeProviderContext.Provider value={{ colorTheme, setColorTheme, glassWallpaper, setGlassWallpaper }}>
      {children}
    </ColorThemeProviderContext.Provider>
  )
}
