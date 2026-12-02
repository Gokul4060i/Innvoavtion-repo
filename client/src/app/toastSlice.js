import { createSlice, nanoid } from '@reduxjs/toolkit';

const slice = createSlice({
  name: 'toast',
  initialState: [],
  reducers: {
    pushToast: {
      reducer(state, { payload }) {
        state.push(payload);
        if (state.length > 4) state.shift();
      },
      prepare: ({ title, description, tone = 'success' }) => ({ payload: { id: nanoid(), title, description, tone } }),
    },
    dismissToast(state, { payload: id }) {
      return state.filter((t) => t.id !== id);
    },
  },
});

export const { pushToast, dismissToast } = slice.actions;
export default slice.reducer;
