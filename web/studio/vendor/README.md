# Local MediaPipe assets

These files are distributed under the [Apache License 2.0](LICENSE).
Copyright Google LLC and the MediaPipe Authors.

- [MediaPipe Tasks Vision 0.10.35](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.35) supplies the unmodified ES module and SIMD WebAssembly runtime. The [license](https://github.com/google-ai-edge/mediapipe/blob/v0.10.35/LICENSE) comes from the corresponding source release.
- [Face Landmarker float16 v1](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) is the unmodified [Google Face Landmarker model bundle](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker). SHA-256 is `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`.

To reproduce in an empty directory, run the following commands. No package installation or model download is required at runtime beyond the site's own static assets.

```sh
npm pack @mediapipe/tasks-vision@0.10.35
tar -xf mediapipe-tasks-vision-0.10.35.tgz
cp package/vision_bundle.mjs package/wasm/vision_wasm_internal.js package/wasm/vision_wasm_internal.wasm .
curl -fsSLO https://raw.githubusercontent.com/google-ai-edge/mediapipe/v0.10.35/LICENSE
curl -fsSLO https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
shasum -a 256 face_landmarker.task
```

The studio loads files only from this directory. Check for network telemetry and test offline inference before changing the runtime version.
