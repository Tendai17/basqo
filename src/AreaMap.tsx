import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { Point } from "./quick";
export default function AreaMap({
  value,
  set,
}: {
  value?: Point;
  set: (p: Point) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const map = L.map(ref.current!, {
      maxBounds: [
        [-24, 23],
        [-14, 35],
      ],
    }).setView(value || [-18.97, 29.8], value ? 12 : 6);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 14,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    if (value) L.circle(value, { radius: 750, color: "#5936df" }).addTo(map);
    map.on("click", ({ latlng }) => set([latlng.lat, latlng.lng]));
    return () => {
      map.remove();
    };
  }, [value]);
  return (
    <div
      style={{ height: 260, zIndex: 0 }}
      ref={ref}
      aria-label="Select an approximate service area"
    />
  );
}
