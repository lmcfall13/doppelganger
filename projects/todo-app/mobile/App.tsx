import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import RootNavigator from './src/navigation/RootNavigator';
import type { RootStackParamList } from './src/navigation/types';
import { AuthProvider } from './src/state/AuthContext';
import { TodosProvider } from './src/state/TodosContext';

const navigation = createNavigationContainerRef<RootStackParamList>();

// Lets Doppelgänger show a screen in its phone, where clicks only inspect. Returns false
// until the app is ready, or when the screen can't be opened now (Stats needs a login), so
// Doppelgänger tries again.
if (typeof window !== 'undefined') {
  (window as Window & { __doppelganger?: { show(name: string): boolean; routes(): string[] | null } }).__doppelganger = {
    // The screens the navigator registers right now, or null while it loads, so Doppelgänger
    // can say a screen isn't open to the app yet instead of waiting.
    routes() {
      return navigation.isReady() ? (navigation.getRootState()?.routeNames ?? null) : null;
    },
    show(name) {
      if (!navigation.isReady() || !navigation.getRootState()?.routeNames.includes(name)) return false;
      navigation.reset({ index: 0, routes: [{ name: name as keyof RootStackParamList }] });
      return true;
    },
  };
}

export default function App() {
  return (
    <AuthProvider>
      <TodosProvider>
        <NavigationContainer ref={navigation}>
          <RootNavigator />
          <StatusBar style="auto" />
        </NavigationContainer>
      </TodosProvider>
    </AuthProvider>
  );
}
