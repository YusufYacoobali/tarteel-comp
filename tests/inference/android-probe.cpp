// One acoustic window from real recitation, including the SDK's int64 recurrent state.
// Compare every output log probability with the identical Node ORT invocation.
#include <onnxruntime_cxx_api.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <stdexcept>
#include <string>
#include <vector>

uint32_t readCount(std::ifstream& input) {
  uint32_t value = 0;
  input.read(reinterpret_cast<char*>(&value), sizeof(value));
  if (!input || value > 16777216) throw std::runtime_error("Invalid fixture size");
  return value;
}
std::vector<uint8_t> readBytes(std::ifstream& input) {
  std::vector<uint8_t> data(readCount(input));
  input.read(reinterpret_cast<char*>(data.data()), data.size());
  if (!input) throw std::runtime_error("Truncated probe fixture");
  return data;
}
int main(int argc, char** argv) {
  if (argc != 3) return 2;
  try {
    Ort::Env env(ORT_LOGGING_LEVEL_WARNING, "TilawahProbe");
    env.DisableTelemetryEvents();
    Ort::SessionOptions options;
    options.SetIntraOpNumThreads(1);
    Ort::Session session(env, argv[1], options);
    Ort::MemoryInfo cpu = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
    std::ifstream input(argv[2], std::ios::binary);
    size_t count = readCount(input);
    if (count != session.GetInputCount()) throw std::runtime_error("Input count mismatch");
    std::vector<std::string> names;
    std::vector<std::vector<uint8_t>> buffers;
    std::vector<Ort::Value> values;
    for (size_t i = 0; i < count; ++i) {
      auto name = readBytes(input);
      names.emplace_back(name.begin(), name.end());
      auto kind = readCount(input);
      std::vector<int64_t> shape(readCount(input));
      for (auto& dim : shape) dim = readCount(input);
      buffers.push_back(readBytes(input));
      auto& data = buffers.back();
      values.push_back(Ort::Value::CreateTensor(cpu, data.data(), data.size(), shape.data(), shape.size(),
        kind == 1 ? ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64 : ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT));
    }
    auto expected = readBytes(input);
    std::vector<const char*> keys;
    for (auto& name : names) keys.push_back(name.c_str());
    const char* head = "log_probs";
    auto output = session.Run(Ort::RunOptions{nullptr}, keys.data(), values.data(), count, &head, 1);
    auto n = output[0].GetTensorTypeAndShapeInfo().GetElementCount();
    if (expected.size() != n * sizeof(float)) throw std::runtime_error("Shape mismatch");
    const float* actual = output[0].GetTensorData<float>();
    float maxError = 0;
    for (size_t i=0; i<n; ++i) {
      float wanted;
      std::memcpy(&wanted, expected.data()+i*sizeof(float), sizeof(float));
      if (!std::isfinite(actual[i]) || !std::isfinite(wanted)) throw std::runtime_error("Nonfinite output");
      maxError = std::max(maxError, std::abs(actual[i]-wanted));
    }
    std::printf("ORT %s: %zu inputs, %zu finite log probabilities, max absolute difference %.8f\n", Ort::GetVersionString().c_str(), count, n, maxError);
    return maxError < 0.01f ? 0 : 1;
  } catch (const std::exception& e) { std::fprintf(stderr,"%s\n",e.what()); return 1; }
}
