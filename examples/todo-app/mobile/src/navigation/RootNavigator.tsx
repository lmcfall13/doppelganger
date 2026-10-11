import { createNativeStackNavigator } from '@react-navigation/native-stack';
import LoginScreen from '../screens/LoginScreen';
import StatsScreen from '../screens/StatsScreen';
import TodoListScreen from '../screens/TodoListScreen';
import { useAuth } from '../state/AuthContext';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Logged out: only Login. Logged in: Todos and Stats.
// Every screen is registered here explicitly, with no file-based routing.
export default function RootNavigator() {
  const { token } = useAuth();

  return (
    <Stack.Navigator>
      {token ? (
        <>
          <Stack.Screen name="Todos" component={TodoListScreen} options={{ title: 'My todos' }} />
          <Stack.Screen name="Stats" component={StatsScreen} options={{ title: 'Stats' }} />
        </>
      ) : (
        <Stack.Screen name="Login" component={LoginScreen} options={{ title: 'Log in' }} />
      )}
    </Stack.Navigator>
  );
}
