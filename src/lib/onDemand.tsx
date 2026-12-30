// A component in its own file, fetched when first asked for. Once it is here it renders at once, in the same update as whatever asked for it
// (React.lazy would show its fallback first, even with the file already fetched). `preload` fetches it ahead; a failed one is tried again.
import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';

export const onDemand = <P extends object>(load: () => Promise<ComponentType<P>>, NotLoaded: ComponentType<P>) => {
  let Loaded: ComponentType<P> | null = null;
  let pending: Promise<void> | null = null;
  const preload = () => (pending ??= load().then((c) => { Loaded = c; }, (err: unknown) => { pending = null; throw err; }));

  const OnDemand = (props: P) => {
    const [, redraw] = useState(false);
    const [failed, setFailed] = useState(false); // offline, or a new version was published since this page was loaded
    useEffect(() => {
      if (!Loaded) void preload().then(() => redraw(true), () => setFailed(true));
    }, []);
    const Shown = Loaded ?? (failed ? NotLoaded : null);
    return Shown && <Shown {...props} />;
  };
  return Object.assign(OnDemand, { preload });
};
