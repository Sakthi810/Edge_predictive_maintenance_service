import axios from "axios";

const API = axios.create({
  baseURL: "http://127.0.0.1:8000"
});

export const predictMachine = (data, mode = "single") =>
  API.post(`/predict?mode=${mode}`, data);

export const predictBatch = (dataList) =>
  API.post("/predict/batch", dataList);

export const getHistory = (params = {}) =>
  API.get("/history", { params });

export const getHistoryStats = () =>
  API.get("/history/stats");
