import { createNativeStackNavigator } from '@react-navigation/native-stack';
import LoginScreen from '../screens/LoginScreen';
import StatsScreen from '../screens/StatsScreen';
import TodoListScreen from '../screens/TodoListScreen';
import { BUILD_MODE } from '../buildMode';
import { useAuth } from '../state/AuthContext';
import type { RootStackParamList } from './types';
import ProfileScreen from '../screens/ProfileScreen';
import UserProfileScreen from '../screens/UserProfileScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Logged out: only Login. Logged in: Todos, Stats, Profile and UserProfile.
// Every screen is registered here explicitly, with no file-based routing.
// On Doppelgänger's Build tab every screen is registered, so it can show any of them (../buildMode.ts).
export default function RootNavigator() {
  const { token } = useAuth();

  return (
    <Stack.Navigator>
      {token || BUILD_MODE ? (
        <>
          <Stack.Screen name="Todos" component={TodoListScreen} options={{ title: 'My todos' }} />
          <Stack.Screen name="Stats" component={StatsScreen} options={{ title: 'Stats' }} />
          <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
          <Stack.Screen name="UserProfile" component={UserProfileScreen} options={{ title: 'You' }} />
        </>
      ) : null}
      {!token || BUILD_MODE ? <Stack.Screen name="Login" component={LoginScreen} options={{ title: 'Log in' }} /> : null}
    </Stack.Navigator>
  );
}
