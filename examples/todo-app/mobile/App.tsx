import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import RootNavigator from './src/navigation/RootNavigator';
import { AuthProvider } from './src/state/AuthContext';
import { TodosProvider } from './src/state/TodosContext';

export default function App() {
  return (
    <AuthProvider>
      <TodosProvider>
        <NavigationContainer>
          <RootNavigator />
          <StatusBar style="auto" />
        </NavigationContainer>
      </TodosProvider>
    </AuthProvider>
  );
}
