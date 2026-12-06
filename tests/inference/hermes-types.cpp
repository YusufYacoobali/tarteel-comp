#include <hermes/hermes.h>
#include <jni.h>
#include <jsi/jsi.h>
#include <fstream>
#include <iterator>
#include <string>

extern "C" JNIEXPORT jstring JNICALL
Java_HermesTypes_check(JNIEnv* env, jclass, jstring source) {
    const char* path = env->GetStringUTFChars(source, nullptr);
    if (!path) return nullptr;
    std::ifstream file(path, std::ios::binary);
    env->ReleaseStringUTFChars(source, path);
    try {
        if (!file) throw std::runtime_error("Unable to open Hermes bytecode");
        std::string bytes{std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>()};
        auto runtime = facebook::hermes::makeHermesRuntime();
        auto buffer = std::make_shared<facebook::jsi::StringBuffer>(std::move(bytes));
        auto result = runtime->evaluateJavaScript(buffer, "types.hbc");
        return env->NewStringUTF(result.asString(*runtime).utf8(*runtime).c_str());
    } catch (const std::exception& error) {
        env->ThrowNew(env->FindClass("java/lang/RuntimeException"), error.what());
        return nullptr;
    }
}
