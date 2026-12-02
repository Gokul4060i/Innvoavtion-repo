import { useDispatch } from 'react-redux';
import { useMemo } from 'react';
import { pushToast } from '@/app/toastSlice';
import { errorMessage } from '@/services/api';

export function useToast() {
  const dispatch = useDispatch();
  return useMemo(
    () => ({
      success: (title, description) => dispatch(pushToast({ title, description, tone: 'success' })),
      error: (title, description) => dispatch(pushToast({ title, description, tone: 'error' })),
      info: (title, description) => dispatch(pushToast({ title, description, tone: 'info' })),
      /** Run an RTK mutation, toast the outcome, and return true on success. */
      async run(promise, successTitle, successDescription) {
        try {
          const res = await promise.unwrap();
          if (successTitle) dispatch(pushToast({ title: successTitle, description: successDescription, tone: 'success' }));
          return res ?? true;
        } catch (e) {
          dispatch(pushToast({ title: 'Could not complete that', description: errorMessage(e), tone: 'error' }));
          return false;
        }
      },
    }),
    [dispatch],
  );
}
