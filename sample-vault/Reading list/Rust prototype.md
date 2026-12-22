# Rust prototype
#rust

Try a bounded channel for indexing work.

~~~rust
let (tx, rx) = std::sync::mpsc::sync_channel::<String>(32);
~~~

Keep the reader independent from the writer in [[Context engine]].
