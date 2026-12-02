import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { Provider, useDispatch } from 'react-redux';
import { MotionConfig } from 'framer-motion';
import { store } from './store';
import AppRoutes from '@/routes/AppRoutes';
import { Toaster } from '@/components/ui';
import { fetchSession } from '@/features/auth/authSlice';
import { ConsentBanner } from '@/components/store/ConsentBanner';
import { ErrorBoundary } from '@/components/ErrorBoundary';

/** Ask the server who we are (reads the httpOnly session cookie). */
function SessionBootstrap() {
  const dispatch = useDispatch();
  useEffect(() => {
    dispatch(fetchSession());
  }, [dispatch]);
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <Provider store={store}>
        <MotionConfig reducedMotion="user">
          <BrowserRouter>
            <SessionBootstrap />
            <AppRoutes />
            <Toaster />
            <ConsentBanner />
          </BrowserRouter>
        </MotionConfig>
      </Provider>
    </ErrorBoundary>
  );
}
