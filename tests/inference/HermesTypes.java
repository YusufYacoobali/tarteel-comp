// A standalone ART process supplies the Java VM required by the Android JSI finalizer.
public class HermesTypes {
    private static native String check(String script);

    public static void main(String[] args) {
        String directory = args[0] + "/";
        for (String library : new String[]{"libc++_shared.so", "libfbjni.so",
                "libjsi.so", "libhermesvm.so", "libcheck.so"}) {
            System.load(directory + library);
        }
        String result = check(directory + "types.hbc");
        if (!"Hermes signed int64 passed".equals(result)) {
            throw new AssertionError(result);
        }
        System.out.println(result);
        System.out.flush();
        System.exit(0);
    }
}
