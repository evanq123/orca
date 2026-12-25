xcrun simctl shutdown $PAD
DT=$(xcrun simctl list devicetypes | grep -m1 'iPad Pro 11-inch' | sed -E 's/.*\((com.apple[^)]*)\).*/\1/'); RT=$(xcrun simctl list runtimes | grep iOS | tail -1 | sed -E 's/.* - (com.apple.*)/\1/')
NEW=$(xcrun simctl create kb-ipad2 "$DT" "$RT"); sed -i '' "s/^PAD=.*/PAD=$NEW/" /tmp/kb-env; PAD=$NEW; echo "pad $PAD"
xcrun simctl boot $PAD; xcrun simctl bootstatus $PAD -b >/dev/null
t $PAD pad testSettings
xcrun simctl install $PAD "$AFTER"; pairup $PAD pad
ev $PAD pad-after; t $PAD pad-after testHost; evend pad-after > /dev/null
