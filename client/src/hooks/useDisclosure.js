import { useCallback, useState } from 'react';

export function useDisclosure(initial = false) {
  const [isOpen, setOpen] = useState(initial);
  const [data, setData] = useState(null);
  const open = useCallback((payload = null) => {
    setData(payload);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  return { isOpen, open, close, data };
}
