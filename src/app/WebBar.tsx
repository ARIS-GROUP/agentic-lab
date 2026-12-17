// Title bar of the browser window: the app's name and logo, the address of the page, the window buttons.
// It is a page of the app shown above the site, which gets no access to the app at all.
import { WindowControls } from "../components/WindowControls";
import { brandName, useBrand } from "../core/brand";

export function WebBar({ url }: { url: string }) {
  const brand = useBrand();
  let host = url;
  try {
    host = new URL(url).host;
  } catch {
    /* keep the raw text */
  }
  return (
    <header className={`titlebar webbar ${brand.logo ? "with-logo" : ""}`} data-tauri-drag-region>
      <div className="tb-brand" data-tauri-drag-region>
        {/* The logo when one is set, otherwise the name: never both. */}
        {brand.logo ? (
          <img className="brand-logo" src={brand.logo} alt={brandName(brand)} data-tauri-drag-region />
        ) : (
          <span className="brand-name" data-tauri-drag-region>
            {brandName(brand)}
          </span>
        )}
      </div>
      <span className="webbar-url mono" title={url} data-tauri-drag-region>
        {host}
      </span>
      <div className="tb-spacer" data-tauri-drag-region />
      <WindowControls />
    </header>
  );
}
