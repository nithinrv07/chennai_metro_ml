"""
Train, evaluate and save the Chennai Metro crowd model.

    python generate_training_data.py   # (re)build the synthetic dataset
    python train_crowd_model.py        # train + evaluate + save

Writes models/crowd_predictor.pkl, models/model_metadata.json and
web/src/data/crowdSnapshot.json (predictions bundled into the web app).
"""
import crowd_model

if __name__ == "__main__":
    model, metrics = crowd_model.train(verbose=True)
    crowd_model.save(model, metrics)
    print(f"Saved model to {crowd_model.MODEL_PATH}")
    print(f"Saved metrics to {crowd_model.METADATA_PATH}")
    print(f"Saved web snapshot to {crowd_model.SNAPSHOT_JSON}")
