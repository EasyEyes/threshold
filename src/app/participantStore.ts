import {
  configureStore,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";

interface Locale {
  language: string;
  direction: string;
}

const session = createSlice({
  name: "session",
  initialState: { language: "", direction: "auto" },
  reducers: {
    setLocale: (_, action: PayloadAction<Locale>) => action.payload,
  },
});

export const { setLocale } = session.actions;
export const createParticipantStore = () =>
  configureStore({ reducer: { session: session.reducer } });
export const selectLocale = (state: { session: Locale }) => state.session;
