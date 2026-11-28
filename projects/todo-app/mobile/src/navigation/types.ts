export type RootStackParamList = {
  Login: undefined;
  Todos: undefined;
  Stats: undefined;
  /** Whose profile. Build's phone opens it with none, and shows a sample person. */
  Profile: { userId: string } | undefined;
  UserProfile: undefined;
};
