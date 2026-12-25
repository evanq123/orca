build
xcrun simctl install $PAD "$AFTER"; ev $PAD pad-after; t $PAD pad-after testHost; evend pad-after > /dev/null
