'use client';

import dynamic from 'next/dynamic';

export type Coordinates = [number, number];

export default dynamic(() => import('./leaflet-map'), {
  ssr: false,
  loading: () => <p className="card p-4">Loading map…</p>,
});
