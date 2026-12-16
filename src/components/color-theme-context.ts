import { createContext, useContext } from "react";

export const COLOR_THEMES = ["zinc", "blue", "rose", "green", "violet", "orange"] as const
export type ColorTheme = (typeof COLOR_THEMES)[number]

export const GLASS_WALLPAPERS = [
  "/bg-glass-1.jpg",
  "/bg-glass-3.jpg",
  "/bg-glass-4.jpg"
] as const
export type GlassWallpaper = (typeof GLASS_WALLPAPERS)[number]

type ColorThemeProviderState = {
  colorTheme: ColorTheme
  setColorTheme: (theme: ColorTheme) => void
  glassWallpaper: GlassWallpaper
  setGlassWallpaper: (wallpaper: GlassWallpaper) => void
}

export const ColorThemeProviderContext = createContext<ColorThemeProviderState>({
  colorTheme: "zinc",
  setColorTheme: () => null,
  glassWallpaper: "/bg-glass-1.jpg",
  setGlassWallpaper: () => null,
})

export const useColorTheme = () => {
  const context = useContext(ColorThemeProviderContext)
  if (context === undefined) {
    throw new Error("useColorTheme must be used within a ColorThemeProvider")
  }
  return context
}
